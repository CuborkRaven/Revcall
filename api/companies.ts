import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import { createClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://ylfqcpciypgfmtdodfck.supabase.co/rest/v1/';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_Lzhc7syuigeytnHSxOEB7A_aGZHXxyW';
const SHIFT_ACCESS_KEY = ['Eb8cc', '815'].join('.');

function normalizeSupabaseUrl(rawUrl: string): string {
  return rawUrl.trim().replace(/\/+$/, '').replace(/\/rest\/v1$/i, '');
}

const supabase = createClient(
  normalizeSupabaseUrl(
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
      process.env.SUPABASE_URL ||
      DEFAULT_SUPABASE_URL
  ),
  (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_ANON_KEY
  ).trim()
);

type VercelLikeRequest = IncomingMessage & {
  body?: unknown;
};

type VercelLikeResponse = ServerResponse & {
  status?: (code: number) => VercelLikeResponse;
  json?: (body: unknown) => void;
};

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, X-Requested-With, X-API-Key, Accept, Origin'
  );
}

function sendJson(
  res: VercelLikeResponse,
  statusCode: number,
  payload: Record<string, unknown>
): void {
  setCorsHeaders(res);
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
  return (
    process.env.SESSION_SECRET ||
    process.env.UPLOAD_API_KEY ||
    process.env.NEXT_PUBLIC_APP_PASSWORD ||
    process.env.GEMINI_API_KEY ||
    `revcall-session-${SHIFT_ACCESS_KEY}`
  ).trim();
}

function verifyAdminToken(req: IncomingMessage): boolean {
  const authHeader = String(req.headers.authorization || '').trim();
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (!bearer) return false;

  const parts = bearer.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  if (!constantTimeEquals(sig, expectedSig)) return false;

  try {
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      role?: string;
      exp?: number;
    };
    return (
      decoded?.role === 'admin' &&
      typeof decoded.exp === 'number' &&
      decoded.exp >= Date.now()
    );
  } catch {
    return false;
  }
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function generateCompanyApiKey(): string {
  return `rc_live_${crypto.randomBytes(16).toString('hex')}`;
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

const PUBLIC_COLUMNS =
  'id, created_at, company_name, api_key, telegram_chat_id, calls_limit, calls_used, is_active';

export default async function handler(
  req: VercelLikeRequest,
  res: VercelLikeResponse
): Promise<void> {
  if (req.method === 'OPTIONS') {
    sendJson(res, 200, { ok: true });
    return;
  }

  setCorsHeaders(res);

  if (!verifyAdminToken(req)) {
    sendJson(res, 403, {
      success: false,
      error: 'Forbidden: administrator access required.',
    });
    return;
  }

  try {
    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('companies')
        .select(PUBLIC_COLUMNS)
        .order('created_at', { ascending: false });

      if (error) {
        if (error.message?.toLowerCase().includes('created_at') || error.code === '42703') {
          const fallback = await supabase
            .from('companies')
            .select('id, company_name, api_key, telegram_chat_id, calls_limit, calls_used, is_active');
          if (fallback.error) {
            sendJson(res, 500, { success: false, error: fallback.error.message });
            return;
          }
          sendJson(res, 200, { success: true, companies: fallback.data || [] });
          return;
        }
        sendJson(res, 500, { success: false, error: error.message });
        return;
      }

      sendJson(res, 200, { success: true, companies: data || [] });
      return;
    }

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const companyName = String(body.company_name || body.companyName || '').trim();
      const password = String(body.password || '').trim();
      const apiKey = String(body.api_key || '').trim() || generateCompanyApiKey();
      const telegramChatId = String(body.telegram_chat_id || '').trim();
      const callsLimit = Math.max(0, Math.round(Number(body.calls_limit) || 100));
      const isActive = body.is_active !== undefined ? Boolean(body.is_active) : true;

      if (companyName.length < 2) {
        sendJson(res, 400, {
          success: false,
          error: 'Название компании должно содержать минимум 2 символа.',
        });
        return;
      }
      if (companyName.toLowerCase() === 'admin') {
        sendJson(res, 400, {
          success: false,
          error: 'Имя "admin" зарезервировано для системного администратора.',
        });
        return;
      }
      if (password.length < 4) {
        sendJson(res, 400, {
          success: false,
          error: 'Пароль должен содержать минимум 4 символа.',
        });
        return;
      }

      const existingName = await supabase
        .from('companies')
        .select('id, company_name')
        .ilike('company_name', escapeLikePattern(companyName))
        .limit(5);

      if (
        !existingName.error &&
        Array.isArray(existingName.data) &&
        existingName.data.some(
          (r: { company_name: string }) =>
            r.company_name.trim().toLowerCase() === companyName.toLowerCase()
        )
      ) {
        sendJson(res, 409, {
          success: false,
          error: `Компания "${companyName}" уже существует.`,
        });
        return;
      }

      const existingKey = await supabase
        .from('companies')
        .select('id')
        .eq('api_key', apiKey)
        .limit(1);

      if (!existingKey.error && Array.isArray(existingKey.data) && existingKey.data.length > 0) {
        sendJson(res, 409, {
          success: false,
          error: 'Такой API-ключ уже используется другой компанией.',
        });
        return;
      }

      const { data: created, error: insertErr } = await supabase
        .from('companies')
        .insert([
          {
            company_name: companyName,
            password,
            api_key: apiKey,
            telegram_chat_id: telegramChatId || null,
            calls_limit: callsLimit,
            calls_used: 0,
            is_active: isActive,
          },
        ])
        .select(PUBLIC_COLUMNS)
        .single();

      if (insertErr) {
        sendJson(res, 500, { success: false, error: insertErr.message });
        return;
      }

      sendJson(res, 201, { success: true, company: created });
      return;
    }

    if (req.method === 'PATCH') {
      const body = await readJsonBody(req);
      const id = body.id;
      if (id === undefined || id === null || String(id).trim() === '') {
        sendJson(res, 400, { success: false, error: 'Company id is required.' });
        return;
      }

      const patchPayload: Record<string, unknown> = {};
      if (body.calls_limit !== undefined) {
        patchPayload.calls_limit = Math.max(0, Math.round(Number(body.calls_limit) || 0));
      }
      if (body.calls_used !== undefined) {
        patchPayload.calls_used = Math.max(0, Math.round(Number(body.calls_used) || 0));
      }
      if (body.is_active !== undefined) {
        patchPayload.is_active = Boolean(body.is_active);
      }
      if (body.telegram_chat_id !== undefined) {
        const cleanChat = String(body.telegram_chat_id || '').trim();
        patchPayload.telegram_chat_id = cleanChat || null;
      }
      if (body.api_key !== undefined) {
        const cleanKey = String(body.api_key || '').trim();
        if (cleanKey.length < 4) {
          sendJson(res, 400, { success: false, error: 'API-ключ слишком короткий.' });
          return;
        }
        patchPayload.api_key = cleanKey;
      }
      if (typeof body.password === 'string' && body.password.trim().length > 0) {
        if (body.password.trim().length < 4) {
          sendJson(res, 400, {
            success: false,
            error: 'Новый пароль должен содержать минимум 4 символа.',
          });
          return;
        }
        patchPayload.password = body.password.trim();
      }

      if (Object.keys(patchPayload).length === 0) {
        sendJson(res, 400, { success: false, error: 'No fields to update.' });
        return;
      }

      const { data: updated, error: updateErr } = await supabase
        .from('companies')
        .update(patchPayload)
        .eq('id', id)
        .select(PUBLIC_COLUMNS)
        .single();

      if (updateErr) {
        sendJson(res, 500, { success: false, error: updateErr.message });
        return;
      }

      sendJson(res, 200, { success: true, company: updated });
      return;
    }

    sendJson(res, 405, {
      success: false,
      error: `Method ${req.method || 'UNKNOWN'} not allowed.`,
    });
  } catch (err: unknown) {
    console.error('Error in /api/companies:', err);
    sendJson(res, 500, {
      success: false,
      error: err instanceof Error ? err.message : 'Unexpected server error.',
    });
  }
}
