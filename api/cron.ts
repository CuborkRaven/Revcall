import crypto from 'crypto';
import type { IncomingMessage, ServerResponse } from 'http';
import { createClient } from '@supabase/supabase-js';

const STALE_THRESHOLD_MS = 20 * 60 * 1000;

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

interface AgentDeviceDbRow {
  device_id: string;
  company_name: string;
  manager_name?: string | null;
  status: string;
  last_seen_at: string;
  alert_sent: boolean;
}

interface DigestCallRow {
  id?: string | number;
  created_at?: string;
  company_name?: string;
  phone?: string | null;
  phone_number?: string | null;
  contact_name?: string | null;
  manager_name?: string | null;
  is_booked?: boolean | null;
  is_business_call?: boolean | null;
  is_lost_revenue?: boolean | null;
  lost_revenue?: number | null;
  currency?: string | null;
  summary?: string | null;
  mistakes?: string[] | string | null;
  follow_up_message?: string | null;
  follow_up_done?: boolean | null;
}

interface CompanyTelegramRow {
  id: string | number;
  company_name: string;
  telegram_bot_token?: string | null;
  telegram_chat_id?: string | null;
  is_active?: boolean;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  AMD: '֏',
  RUB: '₽',
  USD: '$',
  EUR: '€',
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseMistakes(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean);
  }
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item || '').trim()).filter(Boolean);
      }
    } catch {
      return raw.split('\n').map((l) => l.trim()).filter(Boolean);
    }
  }
  return [];
}

function formatAmount(amount: number, currency: string): string {
  const code = (currency || 'RUB').toUpperCase();
  const sym = CURRENCY_SYMBOLS[code] || '₽';
  const num = new Intl.NumberFormat('ru-RU').format(Math.round(amount));
  if (code === 'USD' || code === 'EUR') return `${sym}${num}`;
  return `${num} ${sym}`;
}

function buildWhatsAppUrl(phoneRaw: string, followUpText: string): string {
  const digits = phoneRaw.replace(/\D/g, '');
  const encoded = encodeURIComponent(followUpText);
  if (digits.length >= 7) {
    return `https://wa.me/${digits}?text=${encoded}`;
  }
  return `https://api.whatsapp.com/send?text=${encoded}`;
}

function splitTelegramHtmlChunks(header: string, entries: string[]): string[] {
  const MAX_LEN = 3900;
  const chunks: string[] = [];
  let current = header;

  for (const entry of entries) {
    if ((current + '\n\n' + entry).length > MAX_LEN) {
      if (current.trim()) chunks.push(current);
      current = entry;
    } else {
      current = current ? `${current}\n\n${entry}` : entry;
    }
  }
  if (current.trim()) chunks.push(current);
  return chunks;
}

async function fetchActiveCompaniesMap(): Promise<{
  map: Map<string, CompanyTelegramRow>;
  error: string | null;
}> {
  const compRes = await supabase
    .from('companies')
    .select('id, company_name, telegram_bot_token, telegram_chat_id, is_active')
    .eq('is_active', true);

  let companyRows = (compRes.data as CompanyTelegramRow[] | null) || [];
  let compError = compRes.error;

  if (compError && isMissingColumnError(compError)) {
    const fallbackComp = await supabase
      .from('companies')
      .select('id, company_name, telegram_chat_id, is_active')
      .eq('is_active', true);
    companyRows = (fallbackComp.data as CompanyTelegramRow[] | null) || [];
    compError = fallbackComp.error;
  }

  if (compError) {
    return { map: new Map(), error: compError.message };
  }

  const companiesMap = new Map<string, CompanyTelegramRow>();
  for (const c of companyRows) {
    const key = String(c.company_name || '').trim().toLowerCase();
    if (key) companiesMap.set(key, c);
  }
  return { map: companiesMap, error: null };
}

async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  text: string,
  parseMode?: 'HTML'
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
        ...(parseMode ? { parse_mode: parseMode } : {}),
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

async function runCheckAgentsTask(res: VercelLikeResponse): Promise<void> {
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
      task: 'check-agents',
      error: `Supabase agent_devices error: ${staleRes.error.message}`,
    });
    return;
  }

  const staleDevices = (staleRes.data as AgentDeviceDbRow[]) || [];
  if (staleDevices.length === 0) {
    sendJson(res, 200, {
      success: true,
      task: 'check-agents',
      checkedAt: new Date().toISOString(),
      cutoffIso,
      staleDevicesFound: 0,
      alertsSent: 0,
    });
    return;
  }

  const { map: companiesMap, error: compErr } = await fetchActiveCompaniesMap();
  if (compErr) {
    sendJson(res, 500, { success: false, task: 'check-agents', error: compErr });
    return;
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
    const managerDisplay = String(device.manager_name || '').trim() || 'Не указан';

    const alertText = [
      '🚨 ТРЕВОГА: Устройство пропало из сети без пароля!',
      `Менеджер/Точка: ${managerDisplay}`,
      `Устройство: ${device.device_id}`,
      `Последний онлайн: ${formatReadableTime(device.last_seen_at)}`,
      'Возможная причина: принудительное закрытие приложения (Force Stop), отключение интернета или выключение телефона.',
    ].join('\n');

    const tgRes = await sendTelegramMessage(botToken, chatId, alertText);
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
    task: 'check-agents',
    checkedAt: nowIso,
    cutoffIso,
    staleDevicesFound: staleDevices.length,
    alertsSent: processed.filter((p) => p.telegram_sent).length,
    results: processed,
  });
}

async function runDailyDigestTask(
  req: VercelLikeRequest,
  res: VercelLikeResponse,
  session: { role: 'superadmin' | 'company'; companyName: string } | null
): Promise<void> {
  const requestedCompany =
    session?.role === 'company' ? session.companyName : getQueryParam(req, 'company_name');

  const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

  let callsRes = await supabase
    .from('calls')
    .select(
      'id, created_at, company_name, phone, phone_number, contact_name, manager_name, is_booked, is_business_call, is_lost_revenue, lost_revenue, currency, summary, mistakes, follow_up_message, follow_up_done'
    )
    .gte('created_at', sinceIso)
    .order('created_at', { ascending: false })
    .limit(500);

  if (callsRes.error && isMissingColumnError(callsRes.error)) {
    callsRes = await supabase
      .from('calls')
      .select('*')
      .gte('created_at', sinceIso)
      .order('created_at', { ascending: false })
      .limit(500);
  }

  if (callsRes.error) {
    sendJson(res, 500, { success: false, task: 'daily-digest', error: callsRes.error.message });
    return;
  }

  const allRecentRows = (callsRes.data as DigestCallRow[]) || [];
  const unworkedLostRows = allRecentRows.filter((row) => {
    if (row.is_business_call === false) return false;
    if (row.follow_up_done === true) return false;
    const isLost =
      row.is_lost_revenue !== undefined && row.is_lost_revenue !== null
        ? Boolean(row.is_lost_revenue)
        : !Boolean(row.is_booked) && Number(row.lost_revenue || 0) > 0;
    if (!isLost) return false;
    if (requestedCompany) {
      return (
        String(row.company_name || '').trim().toLowerCase() ===
        requestedCompany.trim().toLowerCase()
      );
    }
    return true;
  });

  if (unworkedLostRows.length === 0) {
    sendJson(res, 200, {
      success: true,
      task: 'daily-digest',
      sentCompanies: 0,
      totalUnworkedLeads: 0,
      message: 'За последние 24 часа неотработанных упущенных звонков не найдено.',
    });
    return;
  }

  const { map: companiesMap, error: compError } = await fetchActiveCompaniesMap();
  if (compError) {
    sendJson(res, 500, { success: false, task: 'daily-digest', error: compError });
    return;
  }

  const grouped = new Map<string, { displayCompany: string; rows: DigestCallRow[] }>();
  for (const row of unworkedLostRows) {
    const displayCompany = String(row.company_name || 'RevCall').trim();
    const key = displayCompany.toLowerCase();
    const existing = grouped.get(key);
    if (existing) {
      existing.rows.push(row);
    } else {
      grouped.set(key, { displayCompany, rows: [row] });
    }
  }

  const envBotToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const envChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();

  const results: Array<{
    company_name: string;
    leads: number;
    total_loss: number;
    telegram_sent: boolean;
    error?: string;
  }> = [];

  for (const [key, group] of grouped.entries()) {
    const companyCfg = companiesMap.get(key);
    const botToken = String(companyCfg?.telegram_bot_token || envBotToken).trim();
    const chatId = String(companyCfg?.telegram_chat_id || envChatId).trim();

    const totalLoss = group.rows.reduce(
      (sum, r) => sum + Math.max(0, Number(r.lost_revenue) || 0),
      0
    );
    const primaryCurrency = String(group.rows[0]?.currency || 'RUB');

    const header = [
      `☀️ <b>Утренний дайджест упущенной выручки · ${escapeHtml(group.displayCompany)}</b>`,
      `За последние 24 часа: <b>${group.rows.length}</b> неотработанных обращений`,
      `Общая упущенная выручка: <b>${escapeHtml(formatAmount(totalLoss, primaryCurrency))}</b>`,
    ].join('\n');

    const entries = group.rows.map((row, idx) => {
      const phone = String(row.phone_number || row.phone || '').trim();
      const contact = String(row.contact_name || '').trim();
      const manager = String(row.manager_name || '').trim();
      const mistakes = parseMistakes(row.mistakes);
      const reason = mistakes[0] || String(row.summary || '').trim() || 'Клиент не записан';
      const rowCurrency = String(row.currency || primaryCurrency);
      const lossFormatted = formatAmount(Math.max(0, Number(row.lost_revenue) || 0), rowCurrency);
      const followUp =
        String(row.follow_up_message || '').trim() ||
        `Здравствуйте${contact ? `, ${contact}` : ''}! Вы обращались в ${group.displayCompany}. Подскажите, удобно ли вам подобрать время для записи?`;
      const waUrl = buildWhatsAppUrl(phone, followUp);

      const titleParts = [
        `<b>${idx + 1}. ${escapeHtml(contact || phone || 'Клиент')}</b>`,
        phone && contact ? `(${escapeHtml(phone)})` : '',
        manager ? `· <i>${escapeHtml(manager)}</i>` : '',
        `· <b>-${escapeHtml(lossFormatted)}</b>`,
      ]
        .filter(Boolean)
        .join(' ');

      return [
        titleParts,
        `Причина: ${escapeHtml(reason)}`,
        `Фраза для возврата: «${escapeHtml(followUp)}»`,
        `<a href="${waUrl}">Написать в WhatsApp →</a>`,
      ].join('\n');
    });

    if (!botToken || !chatId) {
      results.push({
        company_name: group.displayCompany,
        leads: group.rows.length,
        total_loss: totalLoss,
        telegram_sent: false,
        error: 'Telegram Bot Token или Chat ID не настроены.',
      });
      continue;
    }

    const chunks = splitTelegramHtmlChunks(header, entries);
    let allSent = true;
    let lastErr = '';

    for (const chunk of chunks) {
      const tgRes = await sendTelegramMessage(botToken, chatId, chunk, 'HTML');
      if (!tgRes.ok) {
        allSent = false;
        lastErr = tgRes.error || 'Telegram request failed';
      }
    }

    results.push({
      company_name: group.displayCompany,
      leads: group.rows.length,
      total_loss: totalLoss,
      telegram_sent: allSent,
      ...(lastErr ? { error: lastErr } : {}),
    });
  }

  sendJson(res, 200, {
    success: true,
    task: 'daily-digest',
    sentCompanies: results.filter((r) => r.telegram_sent).length,
    totalUnworkedLeads: unworkedLostRows.length,
    results,
  });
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
  const xCronSecret = getHeaderString(req, 'x-cron-secret');
  const querySecret = getQueryParam(req, 'secret');
  const apiKeyHeader = getHeaderString(req, 'x-api-key');
  const cronSecret = (process.env.CRON_SECRET || '').trim();
  const uploadApiKey = (process.env.UPLOAD_API_KEY || '').trim();
  const vercelCronHeader = getHeaderString(req, 'x-vercel-cron');

  const session = bearer ? verifySessionToken(bearer) : null;
  const cronSecretCandidates = [bearer, xCronSecret, querySecret].filter(Boolean);
  const matchesCronSecret = Boolean(
    cronSecret &&
      cronSecretCandidates.some((candidate) => constantTimeEquals(candidate, cronSecret))
  );
  const matchesUploadKey = Boolean(
    uploadApiKey &&
      ((bearer && constantTimeEquals(bearer, uploadApiKey)) ||
        (apiKeyHeader && constantTimeEquals(apiKeyHeader, uploadApiKey)))
  );
  const matchesVercelCron = !cronSecret && vercelCronHeader === '1';

  const rawTask = getQueryParam(req, 'task').toLowerCase();
  const urlPath = (req.url || '').toLowerCase();
  const resolvedTask =
    rawTask ||
    (urlPath.includes('daily-digest') ? 'daily-digest' : 'check-agents');

  if (resolvedTask !== 'check-agents' && resolvedTask !== 'daily-digest') {
    sendJson(res, 400, {
      success: false,
      error: 'Unknown task. Use ?task=check-agents or ?task=daily-digest.',
    });
    return;
  }

  const allowCompanySession = resolvedTask === 'daily-digest' && session?.role === 'company';
  if (
    !matchesCronSecret &&
    !matchesUploadKey &&
    !matchesVercelCron &&
    session?.role !== 'superadmin' &&
    !allowCompanySession
  ) {
    sendJson(res, 401, {
      success: false,
      error:
        'Unauthorized: provide CRON_SECRET via Authorization: Bearer, x-cron-secret header, or ?secret= query parameter.',
    });
    return;
  }

  try {
    if (resolvedTask === 'daily-digest') {
      await runDailyDigestTask(req, res, session);
      return;
    }
    await runCheckAgentsTask(res);
  } catch (err: unknown) {
    console.error(`Error in /api/cron (${resolvedTask}):`, err);
    sendJson(res, 500, {
      success: false,
      task: resolvedTask,
      error: err instanceof Error ? err.message : 'Unexpected error in /api/cron.',
    });
  }
}
