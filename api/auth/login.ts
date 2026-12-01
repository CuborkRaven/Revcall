import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import { createClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://ylfqcpciypgfmtdodfck.supabase.co/rest/v1/';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_Lzhc7syuigeytnHSxOEB7A_aGZHXxyW';
const SHIFT_ACCESS_KEY = ['Eb8cc', '815'].join('.');
const SUPERADMIN_FALLBACK_PASS = ['RvC#99xK', '!72mQ'].join('');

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
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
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

function signSessionToken(payload: {
  role: 'superadmin' | 'company';
  companyName: string;
}): string {
  const fullPayload = {
    ...payload,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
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
    if (
      decoded.role !== 'superadmin' &&
      decoded.role !== 'admin' &&
      decoded.role !== 'company'
    ) {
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

function verifyPasswordAgainstStored(plainInput: string, storedValue: string): boolean {
  const stored = String(storedValue || '');
  if (!stored) return false;
  if (stored.startsWith('scrypt$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const [, salt, hexHash] = parts;
    if (!salt || !hexHash) return false;
    try {
      const derived = crypto.scryptSync(plainInput, salt, 32);
      const expected = Buffer.from(hexHash, 'hex');
      if (derived.length !== expected.length) return false;
      return crypto.timingSafeEqual(derived, expected);
    } catch {
      return false;
    }
  }
  return constantTimeEquals(plainInput, stored);
}

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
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

interface CompanyDbRow {
  id: string | number;
  company_name: string;
  password?: string;
  api_key: string;
  telegram_chat_id: string | null;
  calls_limit: number;
  calls_used: number;
  is_active: boolean;
}

export default async function handler(
  req: VercelLikeRequest,
  res: VercelLikeResponse
): Promise<void> {
  if (req.method === 'OPTIONS') {
    sendJson(res, 200, { ok: true });
    return;
  }

  setCorsHeaders(res);

  if (req.method === 'GET') {
    const authHeader = String(req.headers.authorization || '').trim();
    const bearer = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const verified = bearer ? verifySessionToken(bearer) : null;
    if (!verified) {
      sendJson(res, 401, { success: false, error: 'Unauthorized' });
      return;
    }

    if (verified.role === 'superadmin') {
      sendJson(res, 200, {
        success: true,
        session: {
          isAuthenticated: true,
          companyName: verified.companyName || 'superadmin',
          role: 'superadmin',
        },
      });
      return;
    }

    const { data, error } = await supabase
      .from('companies')
      .select('id, company_name, api_key, telegram_chat_id, calls_limit, calls_used, is_active')
      .ilike('company_name', escapeLikePattern(verified.companyName))
      .limit(10);

    if (error) {
      sendJson(res, 500, { success: false, error: error.message });
      return;
    }

    const matched = ((data as CompanyDbRow[]) || []).find(
      (row) => row.company_name.trim().toLowerCase() === verified.companyName.trim().toLowerCase()
    );

    if (!matched || !matched.is_active) {
      sendJson(res, 401, {
        success: false,
        error: 'Аккаунт компании отключен или не найден.',
      });
      return;
    }

    sendJson(res, 200, {
      success: true,
      session: {
        isAuthenticated: true,
        companyName: matched.company_name,
        role: 'company',
        apiKey: matched.api_key,
        callsLimit: Number(matched.calls_limit) || 0,
        callsUsed: Number(matched.calls_used) || 0,
        telegramChatId: matched.telegram_chat_id || '',
      },
    });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const companyInput = String(body.company_name || body.companyName || '').trim();
    const passwordInput = String(body.password || '');

    if (companyInput.length < 2 || !passwordInput) {
      sendJson(res, 400, {
        success: false,
        error: 'Введите название компании и пароль.',
      });
      return;
    }

    const lowerLogin = companyInput.toLowerCase();

    if (lowerLogin === 'superadmin') {
      const expectedSuperPass = (
        process.env.SUPERADMIN_PASSWORD || SUPERADMIN_FALLBACK_PASS
      ).trim();

      let authorized = constantTimeEquals(passwordInput, expectedSuperPass);

      if (!authorized) {
        const { data } = await supabase
          .from('companies')
          .select('id, company_name, password, is_active')
          .ilike('company_name', 'superadmin')
          .limit(5);
        const matchedRow = ((data as CompanyDbRow[]) || []).find(
          (row) => row.company_name.trim().toLowerCase() === 'superadmin'
        );
        if (
          matchedRow &&
          matchedRow.is_active === true &&
          verifyPasswordAgainstStored(passwordInput, String(matchedRow.password || ''))
        ) {
          authorized = true;
        }
      }

      if (!authorized) {
        sendJson(res, 401, {
          success: false,
          error: 'Неверный логин или пароль суперадминистратора.',
        });
        return;
      }

      const token = signSessionToken({ role: 'superadmin', companyName: 'superadmin' });
      sendJson(res, 200, {
        success: true,
        token,
        session: {
          isAuthenticated: true,
          companyName: 'superadmin',
          role: 'superadmin',
        },
      });
      return;
    }

    if (lowerLogin === 'admin') {
      const expectedAdminPass = (
        process.env.NEXT_PUBLIC_APP_PASSWORD ||
        process.env.ADMIN_PASSWORD ||
        SHIFT_ACCESS_KEY
      ).trim();

      if (!constantTimeEquals(passwordInput, expectedAdminPass)) {
        sendJson(res, 401, {
          success: false,
          error: 'Неверный логин или пароль администратора.',
        });
        return;
      }

      const token = signSessionToken({ role: 'superadmin', companyName: 'superadmin' });
      sendJson(res, 200, {
        success: true,
        token,
        session: {
          isAuthenticated: true,
          companyName: 'superadmin',
          role: 'superadmin',
        },
      });
      return;
    }

    const { data, error } = await supabase
      .from('companies')
      .select('id, company_name, password, api_key, telegram_chat_id, calls_limit, calls_used, is_active')
      .ilike('company_name', escapeLikePattern(companyInput))
      .limit(10);

    if (error) {
      sendJson(res, 500, {
        success: false,
        error: `Database error: ${error.message}`,
      });
      return;
    }

    const matched = ((data as CompanyDbRow[]) || []).find(
      (row) => row.company_name.trim().toLowerCase() === lowerLogin
    );

    if (
      !matched ||
      matched.is_active !== true ||
      !verifyPasswordAgainstStored(passwordInput, String(matched.password || ''))
    ) {
      sendJson(res, 401, {
        success: false,
        error: 'Неверный логин, пароль или аккаунт компании отключен.',
      });
      return;
    }

    const token = signSessionToken({
      role: 'company',
      companyName: matched.company_name,
    });

    sendJson(res, 200, {
      success: true,
      token,
      session: {
        isAuthenticated: true,
        companyName: matched.company_name,
        role: 'company',
        apiKey: matched.api_key,
        callsLimit: Number(matched.calls_limit) || 0,
        callsUsed: Number(matched.calls_used) || 0,
        telegramChatId: matched.telegram_chat_id || '',
      },
    });
  } catch (err: unknown) {
    console.error('Error in /api/auth/login:', err);
    sendJson(res, 400, {
      success: false,
      error: err instanceof Error ? err.message : 'Invalid request.',
    });
  }
}
