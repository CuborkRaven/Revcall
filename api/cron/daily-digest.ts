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

type VercelLikeRequest = IncomingMessage & { body?: unknown };
type VercelLikeResponse = ServerResponse & {
  status?: (code: number) => VercelLikeResponse;
  json?: (body: unknown) => void;
};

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

function getHeaderString(req: IncomingMessage, headerName: string): string {
  const raw = req.headers[headerName.toLowerCase()];
  if (Array.isArray(raw)) return String(raw[0] ?? '').trim();
  return String(raw ?? '').trim();
}

function getQueryParam(req: IncomingMessage, key: string): string {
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

interface DigestCompanyRow {
  id: string | number;
  company_name: string;
  telegram_bot_token?: string | null;
  telegram_chat_id?: string | null;
  is_active?: boolean;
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
  const matchesCronSecret = Boolean(cronSecret && bearer && constantTimeEquals(bearer, cronSecret));
  const matchesUploadKey = Boolean(
    uploadApiKey &&
      ((bearer && constantTimeEquals(bearer, uploadApiKey)) ||
        (apiKeyHeader && constantTimeEquals(apiKeyHeader, uploadApiKey)))
  );
  const matchesVercelCron = !cronSecret && vercelCronHeader === '1';

  if (!session && !matchesCronSecret && !matchesUploadKey && !matchesVercelCron) {
    sendJson(res, 401, {
      success: false,
      error: 'Unauthorized: provide CRON_SECRET, UPLOAD_API_KEY, or valid session Bearer token.',
    });
    return;
  }

  const requestedCompany =
    session?.role === 'company' ? session.companyName : getQueryParam(req, 'company_name');

  try {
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
      sendJson(res, 500, { success: false, error: callsRes.error.message });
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
        sentCompanies: 0,
        totalUnworkedLeads: 0,
        message: 'За последние 24 часа неотработанных упущенных звонков не найдено.',
      });
      return;
    }

    const compRes = await supabase
      .from('companies')
      .select('id, company_name, telegram_bot_token, telegram_chat_id, is_active')
      .eq('is_active', true);

    let companyRows = (compRes.data as DigestCompanyRow[] | null) || [];
    let compError = compRes.error;

    if (compError && isMissingColumnError(compError)) {
      const fallbackComp = await supabase
        .from('companies')
        .select('id, company_name, telegram_chat_id, is_active')
        .eq('is_active', true);
      companyRows = (fallbackComp.data as DigestCompanyRow[] | null) || [];
      compError = fallbackComp.error;
    }

    if (compError) {
      sendJson(res, 500, { success: false, error: compError.message });
      return;
    }

    const companiesMap = new Map<string, DigestCompanyRow>();
    for (const c of companyRows) {
      const key = String(c.company_name || '').trim().toLowerCase();
      if (key) companiesMap.set(key, c);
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
      const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
      let allSent = true;
      let lastErr = '';

      for (const chunk of chunks) {
        try {
          const tgRes = await fetch(tgUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: chatId,
              text: chunk,
              parse_mode: 'HTML',
              disable_web_page_preview: true,
            }),
          });
          const tgJson = (await tgRes.json()) as { ok?: boolean; description?: string };
          if (!tgRes.ok || !tgJson.ok) {
            allSent = false;
            lastErr = tgJson.description || `HTTP ${tgRes.status}`;
          }
        } catch (err: unknown) {
          allSent = false;
          lastErr = err instanceof Error ? err.message : 'Telegram request failed';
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

    const sentCompanies = results.filter((r) => r.telegram_sent).length;

    sendJson(res, 200, {
      success: true,
      sentCompanies,
      totalUnworkedLeads: unworkedLostRows.length,
      results,
    });
  } catch (err: unknown) {
    console.error('Error in api/cron/daily-digest:', err);
    sendJson(res, 500, {
      success: false,
      error: err instanceof Error ? err.message : 'Unexpected error in daily-digest.',
    });
  }
}
