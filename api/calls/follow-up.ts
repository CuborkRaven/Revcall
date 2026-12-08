import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import { createClient } from '@supabase/supabase-js';

function normalizeSupabaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
}

function requireEnv(...names: string[]): string {
  for (const name of names) {
    const value = (process.env[name] || '').trim();
    if (value) return value;
  }
  throw new Error(`[RevCall] Missing required environment variable: ${names.join(' or ')}`);
}

// Server-side code prefers the service role key (bypasses RLS). The anon key is
// only a fallback for setups where the agent_devices RLS migration is not applied yet.
const supabase = createClient(
  normalizeSupabaseUrl(requireEnv('NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL')),
  requireEnv('SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_ANON_KEY')
);

type VercelLikeRequest = IncomingMessage & { body?: unknown };
type VercelLikeResponse = ServerResponse & {
  status?: (code: number) => VercelLikeResponse;
  json?: (body: unknown) => void;
};

function sendJson(
  res: VercelLikeResponse,
  statusCode: number,
  payload: Record<string, unknown>
): void {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    const target = res.status(statusCode);
    if (typeof target.json === 'function') {
      target.json(payload);
      return;
    }
  }
  res.statusCode = statusCode;
  res.end(JSON.stringify(payload));
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getSessionSecret(): string {
  const secret = (process.env.SESSION_SECRET || '').trim();
  if (secret.length < 32) {
    throw new Error('[RevCall] SESSION_SECRET must be set and at least 32 characters long.');
  }
  return secret;
}

function verifySessionToken(
  token: string
): { role: 'superadmin' | 'company'; companyName: string } | null {
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  if (!constantTimeEquals(sig, expectedSig)) return null;

  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      role?: string;
      companyName?: string;
      exp?: number;
    };
    if (!decoded || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return null;
    }
    if (decoded.role !== 'superadmin' && decoded.role !== 'admin' && decoded.role !== 'company') {
      return null;
    }
    if (!decoded.companyName || typeof decoded.companyName !== 'string') return null;
    return {
      role: decoded.role === 'company' ? 'company' : 'superadmin',
      companyName: decoded.companyName,
    };
  } catch {
    return null;
  }
}

function isMissingColumnError(err: { message?: string; code?: string } | null): boolean {
  if (!err) return false;
  const msg = (err.message || '').toLowerCase();
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    msg.includes('column') ||
    msg.includes('schema cache')
  );
}

async function readJsonBody(req: VercelLikeRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
    totalBytes += buf.length;
    if (totalBytes > 256 * 1024) {
      throw new Error('Request payload too large.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Request body must be a JSON object.');
  }
  return parsed as Record<string, unknown>;
}

export default async function handler(
  req: VercelLikeRequest,
  res: VercelLikeResponse
): Promise<void> {
  if (req.method === 'OPTIONS') {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method !== 'PATCH' && req.method !== 'POST') {
    sendJson(res, 405, { success: false, error: 'Method not allowed. Use PATCH.' });
    return;
  }

  try {
    const rawAuth = req.headers.authorization;
    const authHeader = Array.isArray(rawAuth) ? String(rawAuth[0] || '') : String(rawAuth || '');
    const bearer = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const session = bearer ? verifySessionToken(bearer) : null;

    if (!session) {
      sendJson(res, 401, { success: false, error: 'Unauthorized: valid session required.' });
      return;
    }

    const body = await readJsonBody(req);
    const rawId = String(body.id ?? '').trim().replace(/^supa-/, '');
    if (!rawId || !/^[a-zA-Z0-9_-]+$/.test(rawId)) {
      sendJson(res, 400, { success: false, error: 'Valid call id is required.' });
      return;
    }

    if (typeof body.follow_up_done !== 'boolean') {
      sendJson(res, 400, { success: false, error: 'follow_up_done boolean is required.' });
      return;
    }

    const followUpDone = body.follow_up_done;

    const existing = await supabase
      .from('calls')
      .select('id, company_name')
      .eq('id', rawId)
      .limit(1);

    if (existing.error) {
      sendJson(res, 500, { success: false, error: existing.error.message });
      return;
    }

    const targetRow = Array.isArray(existing.data) ? existing.data[0] : null;
    if (!targetRow) {
      sendJson(res, 404, { success: false, error: 'Call record not found.' });
      return;
    }

    if (session.role === 'company') {
      const rowCompany = String(targetRow.company_name || '').trim().toLowerCase();
      if (rowCompany !== session.companyName.trim().toLowerCase()) {
        sendJson(res, 403, {
          success: false,
          error: 'Forbidden: cannot modify calls belonging to another company.',
        });
        return;
      }
    }

    const updated = await supabase
      .from('calls')
      .update({ follow_up_done: followUpDone })
      .eq('id', rawId)
      .select('id, follow_up_done')
      .single();

    if (updated.error) {
      if (isMissingColumnError(updated.error)) {
        sendJson(res, 409, {
          success: false,
          needsMigration: true,
          error: 'Добавьте колонку follow_up_done в таблицу calls (см. SQL-миграцию).',
        });
        return;
      }
      sendJson(res, 500, { success: false, error: updated.error.message });
      return;
    }

    sendJson(res, 200, {
      success: true,
      id: rawId,
      follow_up_done: Boolean(updated.data?.follow_up_done ?? followUpDone),
    });
  } catch (err: unknown) {
    sendJson(res, 400, {
      success: false,
      error: err instanceof Error ? err.message : 'Invalid request.',
    });
  }
}
