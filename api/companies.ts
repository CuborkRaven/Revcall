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
  const secret = (process.env.SESSION_SECRET || '').trim();
  if (secret.length < 32) {
    throw new Error('[RevCall] SESSION_SECRET must be set and at least 32 characters long.');
  }
  return secret;
}

function verifySuperAdminToken(req: IncomingMessage): boolean {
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
      (decoded?.role === 'superadmin' || decoded?.role === 'admin') &&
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
  return `rvc_live_${crypto.randomBytes(16).toString('hex')}`;
}

function isSafeWebhookUrl(rawUrl: string): boolean {
  const clean = rawUrl.trim();
  if (!clean) return true;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '0.0.0.0' ||
      host.startsWith('169.254.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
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

const FULL_COMPANY_COLUMNS =
  'id, created_at, company_name, password, api_key, telegram_bot_token, telegram_chat_id, whatsapp_api_url, whatsapp_token, whatsapp_phone, calls_limit, calls_used, is_active';

const CORE_COMPANY_COLUMNS =
  'id, created_at, company_name, password, api_key, telegram_chat_id, calls_limit, calls_used, is_active';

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

export default async function handler(
  req: VercelLikeRequest,
  res: VercelLikeResponse
): Promise<void> {
  if (req.method === 'OPTIONS') {
    sendJson(res, 200, { ok: true });
    return;
  }

  setCorsHeaders(res);

  if (!verifySuperAdminToken(req)) {
    sendJson(res, 403, {
      success: false,
      error: 'Forbidden: superadmin access required.',
    });
    return;
  }

  try {
    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('companies')
        .select(FULL_COMPANY_COLUMNS)
        .order('created_at', { ascending: false });

      if (!error) {
        sendJson(res, 200, { success: true, companies: data || [] });
        return;
      }

      if (isMissingColumnError(error)) {
        const fallback = await supabase
          .from('companies')
          .select('*');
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

    if (req.method === 'POST') {
      const body = await readJsonBody(req);
      const companyName = String(body.company_name || body.companyName || '').trim();
      const password = String(body.password || '').trim();
      const apiKey = String(body.api_key || '').trim() || generateCompanyApiKey();
      const telegramBotToken = String(body.telegram_bot_token || '').trim();
      const telegramChatId = String(body.telegram_chat_id || '').trim();
      const whatsappApiUrl = String(body.whatsapp_api_url || '').trim();
      const whatsappToken = String(body.whatsapp_token || '').trim();
      const whatsappPhone = String(body.whatsapp_phone || '').trim();
      const callsLimit = Math.max(0, Math.round(Number(body.calls_limit) || 100));
      const isActive = body.is_active !== undefined ? Boolean(body.is_active) : true;

      if (companyName.length < 2) {
        sendJson(res, 400, {
          success: false,
          error: 'Название компании должно содержать минимум 2 символа.',
        });
        return;
      }
      if (companyName.toLowerCase() === 'admin' || companyName.toLowerCase() === 'superadmin') {
        sendJson(res, 400, {
          success: false,
          error: 'Имена "superadmin" и "admin" зарезервированы для системы.',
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
      if (whatsappApiUrl && !isSafeWebhookUrl(whatsappApiUrl)) {
        sendJson(res, 400, {
          success: false,
          error: 'Некорректный или небезопасный WhatsApp API URL (требуется публичный http/https URL).',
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

      const fullPayload = {
        company_name: companyName,
        password,
        api_key: apiKey,
        telegram_bot_token: telegramBotToken || null,
        telegram_chat_id: telegramChatId || null,
        whatsapp_api_url: whatsappApiUrl || null,
        whatsapp_token: whatsappToken || null,
        whatsapp_phone: whatsappPhone || null,
        calls_limit: callsLimit,
        calls_used: 0,
        is_active: isActive,
      };

      const { data: created, error: insertErr } = await supabase
        .from('companies')
        .insert([fullPayload])
        .select('*')
        .single();

      if (insertErr && isMissingColumnError(insertErr)) {
        const corePayload = {
          company_name: companyName,
          password,
          api_key: apiKey,
          telegram_chat_id: telegramChatId || null,
          calls_limit: callsLimit,
          calls_used: 0,
          is_active: isActive,
        };
        const fallbackInsert = await supabase
          .from('companies')
          .insert([corePayload])
          .select(CORE_COMPANY_COLUMNS)
          .single();

        if (fallbackInsert.error) {
          sendJson(res, 500, { success: false, error: fallbackInsert.error.message });
          return;
        }
        sendJson(res, 201, { success: true, company: fallbackInsert.data });
        return;
      }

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
      if (body.company_name !== undefined) {
        const cleanName = String(body.company_name || '').trim();
        if (cleanName.length < 2) {
          sendJson(res, 400, {
            success: false,
            error: 'Название компании должно содержать минимум 2 символа.',
          });
          return;
        }
        if (cleanName.toLowerCase() === 'admin' || cleanName.toLowerCase() === 'superadmin') {
          sendJson(res, 400, {
            success: false,
            error: 'Имена "superadmin" и "admin" зарезервированы для системы.',
          });
          return;
        }
        patchPayload.company_name = cleanName;
      }
      if (body.calls_limit !== undefined) {
        patchPayload.calls_limit = Math.max(0, Math.round(Number(body.calls_limit) || 0));
      }
      if (body.calls_used !== undefined) {
        patchPayload.calls_used = Math.max(0, Math.round(Number(body.calls_used) || 0));
      }
      if (body.is_active !== undefined) {
        patchPayload.is_active = Boolean(body.is_active);
      }
      if (body.telegram_bot_token !== undefined) {
        const cleanBot = String(body.telegram_bot_token || '').trim();
        patchPayload.telegram_bot_token = cleanBot || null;
      }
      if (body.telegram_chat_id !== undefined) {
        const cleanChat = String(body.telegram_chat_id || '').trim();
        patchPayload.telegram_chat_id = cleanChat || null;
      }
      if (body.whatsapp_api_url !== undefined) {
        const cleanWaUrl = String(body.whatsapp_api_url || '').trim();
        if (cleanWaUrl && !isSafeWebhookUrl(cleanWaUrl)) {
          sendJson(res, 400, {
            success: false,
            error: 'Некорректный или небезопасный WhatsApp API URL.',
          });
          return;
        }
        patchPayload.whatsapp_api_url = cleanWaUrl || null;
      }
      if (body.whatsapp_token !== undefined) {
        const cleanWaToken = String(body.whatsapp_token || '').trim();
        patchPayload.whatsapp_token = cleanWaToken || null;
      }
      if (body.whatsapp_phone !== undefined) {
        const cleanWaPhone = String(body.whatsapp_phone || '').trim();
        patchPayload.whatsapp_phone = cleanWaPhone || null;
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
        .select('*')
        .single();

      if (updateErr && isMissingColumnError(updateErr)) {
        const corePatch = { ...patchPayload };
        delete corePatch.telegram_bot_token;
        delete corePatch.whatsapp_api_url;
        delete corePatch.whatsapp_token;
        delete corePatch.whatsapp_phone;
        if (Object.keys(corePatch).length === 0) {
          sendJson(res, 400, {
            success: false,
            error: 'Добавьте колонки telegram_bot_token и whatsapp_* в таблицу companies Supabase.',
          });
          return;
        }
        const fallbackUpdate = await supabase
          .from('companies')
          .update(corePatch)
          .eq('id', id)
          .select(CORE_COMPANY_COLUMNS)
          .single();

        if (fallbackUpdate.error) {
          sendJson(res, 500, { success: false, error: fallbackUpdate.error.message });
          return;
        }
        sendJson(res, 200, { success: true, company: fallbackUpdate.data });
        return;
      }

      if (updateErr) {
        sendJson(res, 500, { success: false, error: updateErr.message });
        return;
      }

      sendJson(res, 200, { success: true, company: updated });
      return;
    }

    if (req.method === 'DELETE') {
      let id: unknown;
      try {
        const parsedUrl = new URL(req.url || '/', 'http://localhost');
        id = parsedUrl.searchParams.get('id');
      } catch {
        id = undefined;
      }
      if (!id) {
        const body = await readJsonBody(req).catch(() => ({}));
        id = (body as { id?: unknown }).id;
      }
      if (id === undefined || id === null || String(id).trim() === '') {
        sendJson(res, 400, { success: false, error: 'Company id is required.' });
        return;
      }

      const { error: deleteErr } = await supabase
        .from('companies')
        .delete()
        .eq('id', id);

      if (deleteErr) {
        sendJson(res, 500, { success: false, error: deleteErr.message });
        return;
      }

      sendJson(res, 200, { success: true, deletedId: id });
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
