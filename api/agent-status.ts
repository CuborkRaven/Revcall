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
  query?: Record<string, unknown>;
};
type VercelLikeResponse = ServerResponse & {
  status?: (code: number) => VercelLikeResponse;
  json?: (body: unknown) => void;
};

type AgentEventType = 'started' | 'stopped_by_password' | 'rebooted_resumed';

interface CompanyDbRow {
  id: string | number;
  company_name: string;
  api_key: string;
  telegram_bot_token?: string | null;
  telegram_chat_id: string | null;
  is_active: boolean;
}

interface ExistingDeviceRow {
  device_id: string;
  manager_name?: string | null;
  status?: string | null;
}

function setCorsHeaders(res: ServerResponse): void {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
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

function verifyMasterAdminApiKey(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  const candidates = [
    (process.env.UPLOAD_API_KEY || '').trim(),
    (process.env.ADMIN_PASSWORD || '').trim(),
    (process.env.SUPERADMIN_PASSWORD || '').trim(),
  ].filter(Boolean);
  return candidates.some((expected) => constantTimeEquals(trimmed, expected));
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

function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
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

function getHeaderString(req: IncomingMessage, headerName: string): string {
  const raw = req.headers[headerName.toLowerCase()];
  if (Array.isArray(raw)) return String(raw[0] ?? '').trim();
  return String(raw ?? '').trim();
}

function getQueryParam(req: VercelLikeRequest, key: string): string {
  if (req.query && req.query[key] !== undefined) {
    const val = req.query[key];
    return Array.isArray(val) ? String(val[0] ?? '').trim() : String(val ?? '').trim();
  }
  try {
    const parsedUrl = new URL(req.url || '/', 'http://localhost');
    return String(parsedUrl.searchParams.get(key) || '').trim();
  } catch {
    return '';
  }
}

async function readJsonBody(req: VercelLikeRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
    totalBytes += buf.length;
    if (totalBytes > 1024 * 64) {
      throw new Error('Request body too large.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function queryCompanyByApiKey(apiKey: string): Promise<CompanyDbRow | null> {
  const res = await supabase
    .from('companies')
    .select('id, company_name, api_key, telegram_bot_token, telegram_chat_id, is_active')
    .eq('api_key', apiKey)
    .limit(1);

  if (!res.error && Array.isArray(res.data)) {
    return (res.data[0] as CompanyDbRow) || null;
  }
  if (res.error && isMissingColumnError(res.error)) {
    const fallback = await supabase
      .from('companies')
      .select('id, company_name, api_key, telegram_chat_id, is_active')
      .eq('api_key', apiKey)
      .limit(1);
    if (!fallback.error && Array.isArray(fallback.data)) {
      return (fallback.data[0] as CompanyDbRow) || null;
    }
  }
  return null;
}

async function queryCompanyByName(companyName: string): Promise<CompanyDbRow | null> {
  const clean = companyName.trim();
  if (!clean) return null;

  const res = await supabase
    .from('companies')
    .select('id, company_name, api_key, telegram_bot_token, telegram_chat_id, is_active')
    .ilike('company_name', escapeLikePattern(clean))
    .limit(10);

  if (!res.error && Array.isArray(res.data)) {
    return (
      (res.data as CompanyDbRow[]).find(
        (r) => r.company_name.trim().toLowerCase() === clean.toLowerCase()
      ) || null
    );
  }
  if (res.error && isMissingColumnError(res.error)) {
    const fallback = await supabase
      .from('companies')
      .select('id, company_name, api_key, telegram_chat_id, is_active')
      .ilike('company_name', escapeLikePattern(clean))
      .limit(10);
    if (!fallback.error && Array.isArray(fallback.data)) {
      return (
        (fallback.data as CompanyDbRow[]).find(
          (r) => r.company_name.trim().toLowerCase() === clean.toLowerCase()
        ) || null
      );
    }
  }
  return null;
}

async function resolveAgentTenant(
  providedApiKey: string,
  bearerToken: string,
  requestedCompanyName: string
): Promise<
  | { ok: true; company: CompanyDbRow | null; isAdminMaster: boolean }
  | { ok: false; statusCode: 401; error: string }
> {
  const cleanKey = providedApiKey.trim();
  const cleanBearer = bearerToken.trim();
  const session = cleanBearer ? verifySessionToken(cleanBearer) : null;

  if (cleanKey) {
    const matched = await queryCompanyByApiKey(cleanKey);
    if (matched) {
      if (matched.is_active !== true) {
        return { ok: false, statusCode: 401, error: 'Неверный API-ключ или аккаунт приостановлен' };
      }
      return { ok: true, company: matched, isAdminMaster: false };
    }
  }

  if (session?.role === 'company') {
    const matched = await queryCompanyByName(session.companyName);
    if (!matched || matched.is_active !== true) {
      return { ok: false, statusCode: 401, error: 'Неверный API-ключ или аккаунт приостановлен' };
    }
    return { ok: true, company: matched, isAdminMaster: false };
  }

  const isAdminMaster =
    session?.role === 'superadmin' || verifyMasterAdminApiKey(cleanKey);

  if (!isAdminMaster) {
    return { ok: false, statusCode: 401, error: 'Неверный API-ключ или аккаунт приостановлен' };
  }

  if (requestedCompanyName.trim()) {
    const matched = await queryCompanyByName(requestedCompanyName.trim());
    if (matched) {
      if (matched.is_active !== true) {
        return { ok: false, statusCode: 401, error: 'Аккаунт компании приостановлен' };
      }
      return { ok: true, company: matched, isAdminMaster: true };
    }
  }

  return { ok: true, company: null, isAdminMaster: true };
}

function formatReadableTime(date: Date): string {
  const formatted = new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Europe/Moscow',
  }).format(date);
  return `${formatted} (MSK)`;
}

async function sendTelegramText(
  botToken: string,
  chatId: string,
  text: string
): Promise<{ ok: boolean; error?: string }> {
  if (!botToken || !chatId) {
    return { ok: false, error: 'Telegram Bot Token или Chat ID не настроены.' };
  }
  try {
    const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
    const tgRes = await fetch(tgUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
      }),
    });
    const tgJson = (await tgRes.json()) as { ok?: boolean; description?: string };
    if (!tgRes.ok || !tgJson.ok) {
      return { ok: false, error: tgJson.description || `Telegram HTTP ${tgRes.status}` };
    }
    return { ok: true };
  } catch (err: unknown) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Telegram request failed',
    };
  }
}

export default async function handler(
  req: VercelLikeRequest,
  res: VercelLikeResponse
): Promise<void> {
  if (req.method === 'OPTIONS') {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { success: false, error: 'Method not allowed. Use POST.' });
    return;
  }

  try {
    const body = await readJsonBody(req);
    const authHeader = getHeaderString(req, 'authorization');
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const providedApiKey = String(
      body.api_key ||
        getQueryParam(req, 'api_key') ||
        getHeaderString(req, 'x-api-key') ||
        bearerToken ||
        ''
    );

    const requestedCompanyName = String(
      body.company_name || body.companyName || ''
    ).trim();

    const tenantAuth = await resolveAgentTenant(
      providedApiKey,
      bearerToken,
      requestedCompanyName
    );
    if (!tenantAuth.ok) {
      sendJson(res, tenantAuth.statusCode, { success: false, error: tenantAuth.error });
      return;
    }

    const matchedCompany = tenantAuth.company;
    const companyName = matchedCompany
      ? matchedCompany.company_name
      : requestedCompanyName;

    if (!companyName || companyName.length < 2) {
      sendJson(res, 400, {
        success: false,
        error: 'company_name is required (minimum 2 characters).',
      });
      return;
    }

    const deviceId = String(body.device_id || body.deviceId || '').trim();
    if (!deviceId || deviceId.length > 128) {
      sendJson(res, 400, {
        success: false,
        error: 'device_id is required and must be 1–128 characters.',
      });
      return;
    }

    const rawEvent = String(body.event ?? '').trim();
    const rawManager = String(body.manager_name || body.managerName || '').trim().slice(0, 128);

    // Fetch existing row to preserve manager_name and detect offline_alert recovery
    const existingRes = await supabase
      .from('agent_devices')
      .select('device_id, manager_name, status')
      .eq('device_id', deviceId)
      .limit(1);

    if (existingRes.error) {
      sendJson(res, 500, {
        success: false,
        error: `Supabase agent_devices error: ${existingRes.error.message}`,
      });
      return;
    }

    const existingRow = (existingRes.data?.[0] as ExistingDeviceRow | undefined) || undefined;
    const effectiveManager = rawManager || String(existingRow?.manager_name || '').trim();

    const botToken = String(
      matchedCompany?.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN || ''
    ).trim();
    const chatId = String(
      matchedCompany?.telegram_chat_id || process.env.TELEGRAM_CHAT_ID || ''
    ).trim();

    const now = new Date();
    const nowIso = now.toISOString();

    // Heartbeat mode when `event` is omitted/empty
    if (!rawEvent) {
      const wasOfflineAlert = existingRow?.status === 'offline_alert';
      const upsertPayload = {
        device_id: deviceId,
        company_name: companyName,
        manager_name: effectiveManager,
        status: 'active',
        last_seen_at: nowIso,
        alert_sent: false,
        updated_at: nowIso,
      };

      const upsertRes = await supabase
        .from('agent_devices')
        .upsert(upsertPayload, { onConflict: 'device_id' })
        .select('*')
        .single();

      if (upsertRes.error) {
        sendJson(res, 500, {
          success: false,
          error: `Supabase agent_devices error: ${upsertRes.error.message}`,
        });
        return;
      }

      let telegramSent = false;
      let telegramError: string | undefined;

      if (wasOfflineAlert) {
        const displayManager = effectiveManager || deviceId;
        const recoveryText = `✅ СВЯЗЬ С УСТРОЙСТВОМ ВОССТАНОВЛЕНА (${displayManager})`;
        const tgRes = await sendTelegramText(botToken, chatId, recoveryText);
        telegramSent = tgRes.ok;
        if (!tgRes.ok) {
          telegramError = tgRes.error;
        }
      }

      sendJson(res, 200, {
        success: true,
        mode: 'heartbeat',
        recovered: wasOfflineAlert,
        device: upsertRes.data || upsertPayload,
        telegramSent,
        ...(telegramError ? { telegramError } : {}),
      });
      return;
    }

    // Status event mode when `event` is provided
    if (
      rawEvent !== 'started' &&
      rawEvent !== 'stopped_by_password' &&
      rawEvent !== 'rebooted_resumed'
    ) {
      sendJson(res, 400, {
        success: false,
        error: 'event must be one of: started, stopped_by_password, rebooted_resumed.',
      });
      return;
    }
    const event: AgentEventType = rawEvent;
    const nextStatus =
      event === 'stopped_by_password' ? 'stopped_by_password' : 'active';

    const upsertPayload = {
      device_id: deviceId,
      company_name: companyName,
      manager_name: effectiveManager,
      status: nextStatus,
      last_seen_at: nowIso,
      alert_sent: false,
      updated_at: nowIso,
    };

    const upsertRes = await supabase
      .from('agent_devices')
      .upsert(upsertPayload, { onConflict: 'device_id' })
      .select('*')
      .single();

    if (upsertRes.error) {
      sendJson(res, 500, {
        success: false,
        error: `Supabase agent_devices error: ${upsertRes.error.message}`,
      });
      return;
    }

    const displayManager = effectiveManager || 'Не указан';
    let telegramSent = false;
    let telegramError: string | undefined;

    let alertText = '';
    if (event === 'started') {
      alertText = `🟢 СЕАНС ЗАПУЩЕН: ${displayManager} (${deviceId}) в сети.`;
    } else if (event === 'stopped_by_password') {
      alertText = [
        '⚠️ РАБОТНИК ОТКЛЮЧИЛ МОНИТОРИНГ (введен пароль)',
        `Менеджер/Точка: ${displayManager}`,
        `Устройство: ${deviceId}`,
        `Время: ${formatReadableTime(now)}`,
      ].join('\n');
    } else if (event === 'rebooted_resumed') {
      alertText = `🔄 УСТРОЙСТВО ПЕРЕЗАГРУЖЕНО: ${displayManager} (${deviceId}) снова в онлайне.`;
    }

    if (alertText) {
      const tgRes = await sendTelegramText(botToken, chatId, alertText);
      telegramSent = tgRes.ok;
      if (!tgRes.ok) {
        telegramError = tgRes.error;
      }
    }

    sendJson(res, 200, {
      success: true,
      mode: 'status',
      event,
      device: upsertRes.data || upsertPayload,
      telegramSent,
      ...(telegramError ? { telegramError } : {}),
    });
  } catch (err: unknown) {
    console.error('Error in /api/agent-status:', err);
    sendJson(res, 500, {
      success: false,
      error: err instanceof Error ? err.message : 'Internal server error in /api/agent-status.',
    });
  }
}
