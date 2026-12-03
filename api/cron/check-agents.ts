import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import { createClient } from '@supabase/supabase-js';

const DEFAULT_SUPABASE_URL = 'https://ylfqcpciypgfmtdodfck.supabase.co/rest/v1/';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_Lzhc7syuigeytnHSxOEB7A_aGZHXxyW';
const SHIFT_ACCESS_KEY = ['Eb8cc', '815'].join('.');
const STALE_THRESHOLD_MS = 25 * 60 * 1000;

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

type VercelLikeRequest = IncomingMessage & { body?: unknown };
type VercelLikeResponse = ServerResponse & {
  status?: (code: number) => VercelLikeResponse;
  json?: (body: unknown) => void;
};

interface AgentDeviceDbRow {
  device_id: string;
  company_name: string;
  manager_name?: string | null;
  status: string;
  last_seen_at: string;
  alert_sent: boolean;
}

interface CompanyTelegramRow {
  id: string | number;
  company_name: string;
  telegram_bot_token?: string | null;
  telegram_chat_id?: string | null;
  is_active?: boolean;
}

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
  return (
    process.env.SESSION_SECRET ||
    process.env.UPLOAD_API_KEY ||
    process.env.NEXT_PUBLIC_APP_PASSWORD ||
    process.env.GEMINI_API_KEY ||
    `revcall-session-${SHIFT_ACCESS_KEY}`
  ).trim();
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

function getHeaderString(req: IncomingMessage, headerName: string): string {
  const raw = req.headers[headerName.toLowerCase()];
  if (Array.isArray(raw)) return String(raw[0] ?? '').trim();
  return String(raw ?? '').trim();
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

function formatReadableTime(isoTimestamp: string): string {
  const parsed = new Date(isoTimestamp);
  const target = Number.isNaN(parsed.getTime()) ? new Date() : parsed;
  const formatted = new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Europe/Moscow',
  }).format(target);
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

  if (req.method !== 'GET' && req.method !== 'POST') {
    sendJson(res, 405, { success: false, error: 'Method not allowed. Use GET or POST.' });
    return;
  }

  const authHeader = getHeaderString(req, 'authorization');
  const bearer = authHeader.toLowerCase().startsWith('bearer ')
    ? authHeader.slice(7).trim()
    : '';
  const apiKeyHeader = getHeaderString(req, 'x-api-key');
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  const uploadApiKey = (process.env.UPLOAD_API_KEY || '').trim();
  const vercelCronHeader = getHeaderString(req, 'x-vercel-cron');

  const session = bearer ? verifySessionToken(bearer) : null;
  const matchesCronSecret = Boolean(
    cronSecret && bearer && constantTimeEquals(bearer, cronSecret)
  );
  const matchesUploadKey = Boolean(
    uploadApiKey &&
      ((bearer && constantTimeEquals(bearer, uploadApiKey)) ||
        (apiKeyHeader && constantTimeEquals(apiKeyHeader, uploadApiKey)))
  );
  const matchesVercelCron = !cronSecret && vercelCronHeader === '1';

  if (
    !matchesCronSecret &&
    !matchesUploadKey &&
    !matchesVercelCron &&
    session?.role !== 'superadmin'
  ) {
    sendJson(res, 401, {
      success: false,
      error: 'Unauthorized: provide Authorization: Bearer <CRON_SECRET>.',
    });
    return;
  }

  try {
    const cutoffIso = new Date(Date.now() - STALE_THRESHOLD_MS).toISOString();

    const staleRes = await supabase
      .from('agent_devices')
      .select('device_id, company_name, manager_name, status, last_seen_at, alert_sent')
      .eq('status', 'active')
      .eq('alert_sent', false)
      .lt('last_seen_at', cutoffIso)
      .limit(200);

    if (staleRes.error) {
      sendJson(res, 500, {
        success: false,
        error: `Supabase agent_devices error: ${staleRes.error.message}`,
      });
      return;
    }

    const staleDevices = (staleRes.data as AgentDeviceDbRow[]) || [];
    if (staleDevices.length === 0) {
      sendJson(res, 200, {
        success: true,
        checkedAt: new Date().toISOString(),
        cutoffIso,
        staleDevicesFound: 0,
        alertsSent: 0,
      });
      return;
    }

    const compRes = await supabase
      .from('companies')
      .select('id, company_name, telegram_bot_token, telegram_chat_id, is_active')
      .eq('is_active', true);

    let companyRows = (compRes.data as CompanyTelegramRow[] | null) || [];
    if (compRes.error && isMissingColumnError(compRes.error)) {
      const fallbackComp = await supabase
        .from('companies')
        .select('id, company_name, telegram_chat_id, is_active')
        .eq('is_active', true);
      companyRows = (fallbackComp.data as CompanyTelegramRow[] | null) || [];
    }

    const companiesMap = new Map<string, CompanyTelegramRow>();
    for (const c of companyRows) {
      const key = String(c.company_name || '').trim().toLowerCase();
      if (key) companiesMap.set(key, c);
    }

    const envBotToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const envChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
    const nowIso = new Date().toISOString();

    const processed: Array<{
      device_id: string;
      company_name: string;
      manager_name: string;
      telegram_sent: boolean;
      error?: string;
    }> = [];

    for (const device of staleDevices) {
      // Claim atomically so concurrent cron runs never fire duplicate alerts
      const updateRes = await supabase
        .from('agent_devices')
        .update({
          status: 'offline_alert',
          alert_sent: true,
          updated_at: nowIso,
        })
        .eq('device_id', device.device_id)
        .eq('status', 'active')
        .eq('alert_sent', false)
        .select('device_id');

      if (updateRes.error || !Array.isArray(updateRes.data) || updateRes.data.length === 0) {
        continue;
      }

      const companyCfg = companiesMap.get(
        String(device.company_name || '').trim().toLowerCase()
      );
      const botToken = String(companyCfg?.telegram_bot_token || envBotToken).trim();
      const chatId = String(companyCfg?.telegram_chat_id || envChatId).trim();
      const managerDisplay = String(device.manager_name || '').trim() || device.device_id;

      const alertText = [
        '🚨 ТРЕВОГА БЕЗОПАСНОСТИ: Потеряна связь с агентом!',
        `Менеджер/Точка: ${managerDisplay}`,
        `Последний сигнал: ${formatReadableTime(device.last_seen_at)}`,
        'Причина: приложение принудительно остановлено (Force Stop), отключен интернет или выключен телефон.',
      ].join('\n');

      const tgRes = await sendTelegramText(botToken, chatId, alertText);
      processed.push({
        device_id: device.device_id,
        company_name: device.company_name,
        manager_name: managerDisplay,
        telegram_sent: tgRes.ok,
        ...(tgRes.error ? { error: tgRes.error } : {}),
      });
    }

    sendJson(res, 200, {
      success: true,
      checkedAt: nowIso,
      cutoffIso,
      staleDevicesFound: staleDevices.length,
      alertsSent: processed.filter((p) => p.telegram_sent).length,
      results: processed,
    });
  } catch (err: unknown) {
    console.error('Error in /api/cron/check-agents:', err);
    sendJson(res, 500, {
      success: false,
      error: err instanceof Error ? err.message : 'Unexpected error in check-agents cron.',
    });
  }
}
