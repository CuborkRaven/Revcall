import crypto from 'crypto';
import fs from 'fs/promises';
import type { IncomingMessage, ServerResponse } from 'http';
import path from 'path';
import formidable, { type Fields, type File as FormidableFile, type Files } from 'formidable';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI, Type } from '@google/genai';

export const config = {
  api: {
    bodyParser: false,
  },
};


type CurrencyCode = 'AMD' | 'RUB' | 'USD' | 'EUR';
type OutputLang = 'ru' | 'en' | 'hy';

interface ChecklistRuleInput {
  title: string;
  description?: string;
  isCritical?: boolean;
  enabled?: boolean;
}

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  AMD: '֏',
  RUB: '₽',
  USD: '$',
  EUR: '€',
};

const MULTILINGUAL_SYSTEM_PROMPT = `Ты — RevCall, жесткий ИИ-аудитор отдела продаж и ресепшена для локального бизнеса.
Твоя задача — анализировать записи входящих телефонных звонков и переписки в мессенджерах и соцсетях (Instagram, Telegram, WhatsApp и др.) и выявлять потерянную выручку.
Ты оцениваешь качество работы администратора по шкале от 1 до 10, проверяешь, является ли обращение рабочим (is_business_call) и целевым клиентом (isTargetLead), записался ли клиент (is_booked / isBooked), оцениваешь сумму упущенной выручки (lost_revenue / potentialRevenue), перечисляешь конкретные ошибки администратора (mistakes) и пишешь готовое вежливое сообщение для возврата клиента в WhatsApp (follow_up_message).`;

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

function isSafeWebhookUrl(rawUrl: string): boolean {
  const clean = rawUrl.trim();
  if (!clean) return false;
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

interface CompanyDbRow {
  id: string | number;
  company_name: string;
  api_key: string;
  telegram_bot_token?: string | null;
  telegram_chat_id: string | null;
  whatsapp_api_url?: string | null;
  whatsapp_token?: string | null;
  whatsapp_phone?: string | null;
  calls_limit: number;
  calls_used: number;
  is_active: boolean;
}

type TenantAuthResult =
  | {
      ok: true;
      company: CompanyDbRow | null;
      isAdminMaster: boolean;
    }
  | {
      ok: false;
      statusCode: 401 | 402;
      error: string;
    };

const FULL_COMPANY_SELECT =
  'id, company_name, api_key, telegram_bot_token, telegram_chat_id, whatsapp_api_url, whatsapp_token, whatsapp_phone, calls_limit, calls_used, is_active';
const CORE_COMPANY_SELECT =
  'id, company_name, api_key, telegram_chat_id, calls_limit, calls_used, is_active';

async function queryCompanyByApiKey(apiKey: string): Promise<CompanyDbRow | null> {
  const res = await supabase
    .from('companies')
    .select(FULL_COMPANY_SELECT)
    .eq('api_key', apiKey)
    .limit(1);

  if (!res.error && Array.isArray(res.data)) {
    return (res.data[0] as CompanyDbRow) || null;
  }
  if (res.error && isMissingColumnError(res.error)) {
    const fallback = await supabase
      .from('companies')
      .select(CORE_COMPANY_SELECT)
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
    .select(FULL_COMPANY_SELECT)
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
      .select(CORE_COMPANY_SELECT)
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

async function resolveTenantAccess(
  providedApiKey: string,
  bearerToken: string,
  requestedCompanyName: string
): Promise<TenantAuthResult> {
  const cleanKey = providedApiKey.trim();
  const cleanBearer = bearerToken.trim();
  const session = cleanBearer ? verifySessionToken(cleanBearer) : null;

  // 1. Direct API key lookup in Supabase `companies` table
  if (cleanKey) {
    const matched = await queryCompanyByApiKey(cleanKey);
    if (matched) {
      if (matched.is_active !== true) {
        return {
          ok: false,
          statusCode: 401,
          error: 'Неверный API-ключ или аккаунт приостановлен',
        };
      }
      if (Number(matched.calls_used || 0) >= Number(matched.calls_limit || 0)) {
        return {
          ok: false,
          statusCode: 402,
          error: 'Лимит звонков по тарифу исчерпан',
        };
      }
      return { ok: true, company: matched, isAdminMaster: false };
    }
  }

  // 2. Company HMAC session token fallback (web dashboard)
  if (session?.role === 'company') {
    const matched = await queryCompanyByName(session.companyName);
    if (!matched || matched.is_active !== true) {
      return {
        ok: false,
        statusCode: 401,
        error: 'Неверный API-ключ или аккаунт приостановлен',
      };
    }
    if (Number(matched.calls_used || 0) >= Number(matched.calls_limit || 0)) {
      return {
        ok: false,
        statusCode: 402,
        error: 'Лимит звонков по тарифу исчерпан',
      };
    }
    return { ok: true, company: matched, isAdminMaster: false };
  }

  // 3. Superadmin authorization
  const isAdminMaster =
    session?.role === 'superadmin' || verifyMasterAdminApiKey(cleanKey);

  if (!isAdminMaster) {
    return {
      ok: false,
      statusCode: 401,
      error: 'Неверный API-ключ или аккаунт приостановлен',
    };
  }

  if (requestedCompanyName.trim()) {
    const matched = await queryCompanyByName(requestedCompanyName.trim());
    if (matched) {
      if (matched.is_active !== true) {
        return {
          ok: false,
          statusCode: 401,
          error: 'Неверный API-ключ или аккаунт приостановлен',
        };
      }
      if (Number(matched.calls_used || 0) >= Number(matched.calls_limit || 0)) {
        return {
          ok: false,
          statusCode: 402,
          error: 'Лимит звонков по тарифу исчерпан',
        };
      }
      return { ok: true, company: matched, isAdminMaster: true };
    }
  }

  return { ok: true, company: null, isAdminMaster: true };
}

function resolveCurrency(raw: unknown): CurrencyCode {
  const val = String(raw || '').toUpperCase();
  if (val === 'AMD' || val === 'RUB' || val === 'USD' || val === 'EUR') {
    return val;
  }
  return 'RUB';
}

function resolveOutputLanguage(rawReportLang: unknown, rawLang: unknown): OutputLang {
  const r = String(rawReportLang || '').toLowerCase();
  if (r === 'en' || r === 'hy' || r === 'ru') return r;
  const l = String(rawLang || '').toLowerCase();
  if (l === 'en' || l === 'hy' || l === 'ru') return l;
  return 'ru';
}

function getOutputLanguageDirective(lang: OutputLang): string {
  if (lang === 'en') {
    return 'CRITICAL OUTPUT LANGUAGE REQUIREMENT: Regardless of whether the source call or chat is in Russian, English, Armenian (including translit/Latin), or mixed code-switching, you MUST write ALL JSON text fields (clientName, serviceRequested, adminName, summary, leakReason, mistakes, strengths, compactDialogue[].text, telegramDraft, follow_up_message) in crisp, natural business ENGLISH. Preserve exact people names, phone numbers, and numeric amounts. Keep compactDialogue[].speaker strictly as "Клиент" or "Администратор".';
  }
  if (lang === 'hy') {
    return 'CRITICAL OUTPUT LANGUAGE REQUIREMENT: Անկախ նրանից, թե զանգը կամ նամակագրությունը ռուսերեն, անգլերեն, հայերեն (կամ լատինատառ հայերեն / խառը խոսք) է, պարտադիր գրիր JSON հաշվետվության ԲՈԼՈՐ տեքստային դաշտերը (clientName, serviceRequested, adminName, summary, leakReason, mistakes, strengths, compactDialogue[].text, telegramDraft, follow_up_message) մաքուր և գործնական ՀԱՅԵՐԵՆՈՎ (հայկական տառերով): Ճշգրիտ պահպանիր անունները, հեռախոսահամարները և գումարները: compactDialogue[].speaker դաշտը թող խիստ "Клиент" կամ "Администратор" սխեմայի համատեղելիության համար:';
  }
  return 'CRITICAL OUTPUT LANGUAGE REQUIREMENT: На каком бы языке ни вёлся исходный разговор или переписка (на русском, английском, армянском, латинице/транслите или в смешанном стиле code-switching), ты ОБЯЗАН писать ВСЕ текстовые поля JSON (clientName, serviceRequested, adminName, summary, leakReason, mistakes, strengths, compactDialogue[].text, telegramDraft, follow_up_message) строго на грамотном деловом РУССКОМ языке. Точно сохраняй имена, номера телефонов и денежные суммы. Поле compactDialogue[].speaker оставляй строго "Клиент" или "Администратор".';
}

function normalizeAudioMimeType(mimetype: string, originalname: string): string {
  const lowerMime = (mimetype || '').toLowerCase();
  const ext = path.extname(originalname || '').toLowerCase();

  if (lowerMime.includes('wav') || ext === '.wav') return 'audio/wav';
  if (lowerMime.includes('mpeg') || lowerMime.includes('mp3') || ext === '.mp3') return 'audio/mp3';
  if (lowerMime.includes('ogg') || ext === '.ogg') return 'audio/ogg';
  if (lowerMime.includes('webm') || ext === '.webm') return 'audio/webm';
  if (lowerMime.includes('mp4') || lowerMime.includes('m4a') || ext === '.m4a') return 'audio/mp4';
  if (lowerMime.includes('amr') || ext === '.amr') return 'audio/amr';
  if (lowerMime.includes('aac') || ext === '.aac') return 'audio/aac';
  if (lowerMime.includes('flac') || ext === '.flac') return 'audio/flac';

  return lowerMime || 'audio/mp3';
}

function getFieldString(fields: Fields, key: string): string {
  const val = fields[key];
  if (Array.isArray(val)) {
    return String(val[0] ?? '').trim();
  }
  if (val === undefined || val === null) {
    return '';
  }
  return String(val).trim();
}

function getUploadedAudioFile(files: Files): FormidableFile | null {
  const candidate = files.audio || files.audioFile || Object.values(files)[0];
  if (!candidate) return null;
  if (Array.isArray(candidate)) {
    return candidate[0] ?? null;
  }
  return candidate;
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

function parseChecklistRules(raw: unknown): ChecklistRuleInput[] {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (r): r is ChecklistRuleInput => Boolean(r && r.enabled !== false && r.title)
    );
  } catch {
    return [];
  }
}

function extractPhoneNumber(text: string): string {
  const match = text.match(/(\+?\d[\d\s\-()]{6,}\d)/);
  return match ? match[1].trim() : '';
}

function parseMultipartForm(
  req: IncomingMessage
): Promise<{ fields: Fields; files: Files }> {
  const form = formidable({
    multiples: false,
    maxFileSize: 25 * 1024 * 1024,
    allowEmptyFiles: false,
  });

  return new Promise((resolve, reject) => {
    form.parse(req, (err, fields, files) => {
      if (err) {
        reject(err);
        return;
      }
      resolve({ fields, files });
    });
  });
}

async function readJsonBody(req: VercelLikeRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }

  const MAX_JSON_BYTES = 2 * 1024 * 1024;
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
    totalBytes += buf.length;
    if (totalBytes > MAX_JSON_BYTES) {
      throw new Error('JSON payload exceeds 2 MB limit.');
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

  setCorsHeaders(res);

  if (req.method !== 'POST') {
    sendJson(res, 405, {
      success: false,
      error: `Method ${req.method || 'UNKNOWN'} not allowed. Use POST.`,
    });
    return;
  }

  let tempFilePath: string | null = null;

  try {
    const authHeader = getHeaderString(req, 'authorization');
    const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const headerOrQueryKey =
      getQueryParam(req, 'api_key') || getHeaderString(req, 'x-api-key') || bearerToken;
    const contentType = getHeaderString(req, 'content-type').toLowerCase();

    let providedApiKey = headerOrQueryKey;
    let companyName = '';
    let phone = '';
    let contactName = '';
    let managerName = '';
    let rawTranscriptText = '';
    let currencyRaw: unknown;
    let reportLangRaw: unknown;
    let langRaw: unknown;
    let avgCheckRaw: unknown;
    let customSystemPrompt = '';
    let checklistRules: ChecklistRuleInput[] = [];
    const adminEnvChatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
    const envBotToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    let requestBotToken = '';
    let requestChatId = '';
    let uploadedAudio: FormidableFile | null = null;

    if (contentType.includes('multipart/form-data')) {
      const { fields, files } = await parseMultipartForm(req);
      uploadedAudio = getUploadedAudioFile(files);
      if (uploadedAudio?.filepath) {
        tempFilePath = uploadedAudio.filepath;
      }

      providedApiKey = getFieldString(fields, 'api_key') || headerOrQueryKey;
      companyName = getFieldString(fields, 'company_name') || getFieldString(fields, 'companyName');
      phone = getFieldString(fields, 'phone_number') || getFieldString(fields, 'phone');
      contactName = getFieldString(fields, 'contact_name') || getFieldString(fields, 'contactName');
      managerName = getFieldString(fields, 'manager_name') || getFieldString(fields, 'managerName');
      rawTranscriptText = getFieldString(fields, 'transcriptText');
      currencyRaw = getFieldString(fields, 'currency');
      reportLangRaw = getFieldString(fields, 'reportLanguage');
      langRaw = getFieldString(fields, 'language');
      avgCheckRaw = getFieldString(fields, 'avgCheck');
      customSystemPrompt = getFieldString(fields, 'customSystemPrompt');
      checklistRules = parseChecklistRules(getFieldString(fields, 'checklistRules'));
      requestBotToken = getFieldString(fields, 'telegram_bot_token');
      requestChatId = getFieldString(fields, 'telegram_chat_id');
    } else if (contentType.includes('application/json') || !contentType) {
      let jsonBody: Record<string, unknown>;
      try {
        jsonBody = await readJsonBody(req);
      } catch (err: unknown) {
        sendJson(res, 400, {
          success: false,
          error: err instanceof Error ? err.message : 'Invalid JSON request body.',
        });
        return;
      }

      providedApiKey = String(jsonBody.api_key || '').trim() || headerOrQueryKey;
      companyName = String(jsonBody.company_name || jsonBody.companyName || '').trim();
      phone = String(jsonBody.phone_number || jsonBody.phone || '').trim();
      contactName = String(jsonBody.contact_name || jsonBody.contactName || '').trim();
      managerName = String(jsonBody.manager_name || jsonBody.managerName || '').trim();
      rawTranscriptText = String(jsonBody.transcriptText || '').trim();
      currencyRaw = jsonBody.currency;
      reportLangRaw = jsonBody.reportLanguage;
      langRaw = jsonBody.language;
      avgCheckRaw = jsonBody.avgCheck;
      customSystemPrompt = String(jsonBody.customSystemPrompt || '').trim();
      checklistRules = parseChecklistRules(jsonBody.checklistRules);
      requestBotToken = String(jsonBody.telegram_bot_token || '').trim();
      requestChatId = String(jsonBody.telegram_chat_id || '').trim();
    } else {
      const quickCheck = await resolveTenantAccess(headerOrQueryKey, bearerToken, '');
      if (!quickCheck.ok) {
        sendJson(res, quickCheck.statusCode, {
          success: false,
          error: quickCheck.error,
        });
        return;
      }
      sendJson(res, 400, {
        success: false,
        error:
          'Content-Type must be multipart/form-data (audio) or application/json (transcriptText).',
      });
      return;
    }

    const tenantAuth = await resolveTenantAccess(providedApiKey, bearerToken, companyName);
    if (!tenantAuth.ok) {
      sendJson(res, tenantAuth.statusCode, {
        success: false,
        error: tenantAuth.error,
      });
      return;
    }

    const matchedCompany = tenantAuth.company;
    if (matchedCompany) {
      companyName = matchedCompany.company_name;
    }

    if (!process.env.GEMINI_API_KEY) {
      sendJson(res, 500, {
        success: false,
        error: 'Server configuration error: GEMINI_API_KEY is missing.',
      });
      return;
    }

    if (!companyName || companyName.length < 2) {
      sendJson(res, 400, {
        success: false,
        error: 'company_name is required (minimum 2 characters).',
      });
      return;
    }

    const hasAudio = Boolean(uploadedAudio && uploadedAudio.filepath);
    const hasText = rawTranscriptText.length >= 15;

    if (!hasAudio && !hasText) {
      sendJson(res, 400, {
        success: false,
        error: uploadedAudio
          ? 'Uploaded audio file is invalid or empty.'
          : 'Provide an audio file (multipart/form-data) or transcriptText of at least 15 characters (application/json).',
      });
      return;
    }

    const currency = resolveCurrency(currencyRaw);
    const currencySymbol = CURRENCY_SYMBOLS[currency];
    const outputLanguage = resolveOutputLanguage(reportLangRaw, langRaw);
    const avgCheck = Math.max(1, Number(avgCheckRaw) || 15000);

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const MODEL_CANDIDATES = [
      'gemini-3-flash-preview',
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
      'gemini-4-hydrogen',
    ];

    const getRetryDisposition = (
      err: unknown
    ): 'wait-retry' | 'immediate-fallback' | null => {
      const msg = err instanceof Error ? err.message : String(err || '');
      const lower = msg.toLowerCase();
      const status = (err as { status?: number })?.status;
      if (
        status === 503 ||
        status === 429 ||
        lower.includes('503') ||
        lower.includes('429') ||
        lower.includes('unavailable') ||
        lower.includes('resource_exhausted') ||
        lower.includes('overloaded') ||
        lower.includes('high demand') ||
        lower.includes('quota') ||
        lower.includes('rate limit')
      ) {
        return 'wait-retry';
      }
      if (
        status === 404 ||
        lower.includes('404') ||
        lower.includes('not found') ||
        lower.includes('is not supported for generatecontent')
      ) {
        return 'immediate-fallback';
      }
      return null;
    };

    const generateContentWithFallback = async (
      request: Omit<Parameters<typeof ai.models.generateContent>[0], 'model'>
    ) => {
      let lastError: unknown;
      for (const model of MODEL_CANDIDATES) {
        try {
          return await ai.models.generateContent({ ...request, model });
        } catch (err) {
          lastError = err;
          const disposition = getRetryDisposition(err);
          if (!disposition) throw err;
          if (disposition === 'wait-retry') {
            await new Promise((resolve) => setTimeout(resolve, 2000));
          }
        }
      }
      try {
        const pager = await ai.models.list();
        for await (const m of pager) {
          const name = (m.name || '').replace(/^models\//, '');
          const actions = m.supportedActions || [];
          if (
            name &&
            !MODEL_CANDIDATES.includes(name) &&
            name.includes('gemini') &&
            (actions.length === 0 || actions.includes('generateContent'))
          ) {
            try {
              return await ai.models.generateContent({ ...request, model: name });
            } catch (err) {
              lastError = err;
              const disposition = getRetryDisposition(err);
              if (!disposition) throw err;
              if (disposition === 'wait-retry') {
                await new Promise((resolve) => setTimeout(resolve, 2000));
              }
            }
          }
        }
      } catch {
        // ignore list fallback failure
      }
      throw lastError instanceof Error
        ? lastError
        : new Error('No available Gemini model succeeded.');
    };

    const uploadAuditSchema = {
      type: Type.OBJECT,
      properties: {
        clientName: {
          type: Type.STRING,
          description: 'Client name and brief inquiry context (e.g. Alex P. or Armen M.).',
        },
        channel: {
          type: Type.STRING,
          description: 'Strictly "Звонок" or "Переписка".',
        },
        durationOrLength: {
          type: Type.STRING,
          description: 'Call duration (e.g. "02:35") or chat length (e.g. "9 сообщ.").',
        },
        serviceRequested: {
          type: Type.STRING,
          description: 'Short name of the requested service or product.',
        },
        adminName: {
          type: Type.STRING,
          description: 'Admin/manager name from the conversation, or "Администратор"/"Admin".',
        },
        is_business_call: {
          type: Type.BOOLEAN,
          description: 'True for legitimate business/customer calls; false only for spam/wrong numbers/personal calls.',
        },
        isTargetLead: {
          type: Type.BOOLEAN,
          description: 'Whether the inquiry is a qualified target lead.',
        },
        is_booked: {
          type: Type.BOOLEAN,
          description:
            'True if the client booked an appointment/service or left confirmed booking details; false if lost.',
        },
        isLostLead: {
          type: Type.BOOLEAN,
          description: 'True if a qualified lead was lost without booking.',
        },
        lost_revenue: {
          type: Type.INTEGER,
          description: `Estimated lost revenue in ${currency} (0 if is_booked is true or non-target).`,
        },
        score: {
          type: Type.INTEGER,
          description: 'Admin quality score from 1 to 10.',
        },
        summary: {
          type: Type.STRING,
          description: 'Concise 1-2 sentence audit summary.',
        },
        leakReason: {
          type: Type.STRING,
          description: 'Specific reason the lead leaked, or positive booking outcome.',
        },
        mistakes: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Concrete mistakes made by the administrator (empty array if none).',
        },
        strengths: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Admin strengths observed in the dialogue (1-2 items).',
        },
        compactDialogue: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              speaker: {
                type: Type.STRING,
                description: 'Strictly "Клиент" or "Администратор".',
              },
              text: {
                type: Type.STRING,
                description: 'Condensed key turn in the target report language.',
              },
            },
            required: ['speaker', 'text'],
          },
          description: 'Compact 4-8 turn summary dialogue.',
        },
        follow_up_message: {
          type: Type.STRING,
          description:
            'Short polite WhatsApp/messenger follow-up message to recover an unbooked client (or confirm booking details).',
        },
        telegramDraft: {
          type: Type.STRING,
          description: `Ready-to-send Telegram owner alert with amounts in ${currencySymbol} (${currency}).`,
        },
        transcript: {
          type: Type.STRING,
          description: 'Verbatim or clean dialogue transcript.',
        },
      },
      required: [
        'clientName',
        'channel',
        'durationOrLength',
        'serviceRequested',
        'adminName',
        'is_business_call',
        'isTargetLead',
        'is_booked',
        'isLostLead',
        'lost_revenue',
        'score',
        'summary',
        'leakReason',
        'mistakes',
        'strengths',
        'compactDialogue',
        'follow_up_message',
        'telegramDraft',
        'transcript',
      ],
    };

    const checklistBlock =
      checklistRules.length > 0
        ? `\n\nMandatory owner checklist rules to verify:\n${checklistRules
            .map(
              (rule, idx) =>
                `${idx + 1}. ${rule.title}${rule.isCritical ? ' [CRITICAL RULE]' : ''}${
                  rule.description ? ` — ${rule.description}` : ''
                }`
            )
            .join('\n')}\nFlag any violation inside mistakes and penalize the score.`
        : '';

    const basePrompt = customSystemPrompt || MULTILINGUAL_SYSTEM_PROMPT;
    const langDirective = getOutputLanguageDirective(outputLanguage);
    const sourceMode = hasAudio ? 'Звонок' : 'Переписка';

    const systemInstruction = `${basePrompt.replace(/CallAudit AI/g, 'RevCall')}

Multilingual Audio & Chat Recognition:
- The source call audio or social/messenger chat may be in Russian, English, or Armenian (including spoken Eastern/Western Armenian dialects, street slang, mixed code-switching across Armenian, Russian, and English, and Armenian written in Latin script/translit).
- Accurately capture intent, tone, names, phone numbers, and prices without distortion.
${checklistBlock}

${langDirective}

Audit Context:
- Company: ${companyName}
- Source Type: ${sourceMode}${contactName ? `\n- Known Caller Contact Name: ${contactName}` : ''}${
      managerName ? `\n- Assigned Manager / Branch: ${managerName}` : ''
    }
- Keep "summary" concise (1 clear sentence describing outcome and key detail).
- Reference average ticket for lost revenue estimation: ${avgCheck} ${currencySymbol} (${currency}). If is_booked is true or isTargetLead is false or is_business_call is false, set lost_revenue to 0.`;

    let contents: Parameters<typeof ai.models.generateContent>[0]['contents'];

    if (hasAudio && uploadedAudio) {
      const audioBuffer = await fs.readFile(uploadedAudio.filepath);
      if (!audioBuffer || audioBuffer.length === 0) {
        sendJson(res, 400, {
          success: false,
          error: 'Uploaded audio file is empty.',
        });
        return;
      }

      const base64Audio = audioBuffer.toString('base64');
      const mimeType = normalizeAudioMimeType(
        uploadedAudio.mimetype || '',
        uploadedAudio.originalFilename || ''
      );

      contents = {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Audio,
            },
          },
          {
            text: `Transcribe and analyze this inbound phone call for company "${companyName}"${
              phone ? ` (caller phone: ${phone})` : ''
            }${contactName ? ` (contact: ${contactName})` : ''}${
              managerName ? ` (manager/branch: ${managerName})` : ''
            }. Put the full verbatim transcript (labeled "Клиент:" / "Администратор:") in "transcript", set "channel" to "Звонок", and return the complete structured JSON audit.`,
          },
        ],
      };
    } else {
      contents = `Analyze this customer conversation / social media & messenger chat for company "${companyName}"${
        phone ? ` (phone: ${phone})` : ''
      }${contactName ? ` (contact: ${contactName})` : ''}${
        managerName ? ` (manager/branch: ${managerName})` : ''
      }. Set "channel" to "Переписка" (unless clearly a phone transcript) and return the complete structured JSON audit:\n\n${rawTranscriptText}`;
    }

    const geminiResponse = await generateContentWithFallback({
      contents,
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: uploadAuditSchema,
      },
    });

    const parsed = JSON.parse((geminiResponse.text || '{}').trim()) as {
      clientName?: string;
      channel?: string;
      durationOrLength?: string;
      serviceRequested?: string;
      adminName?: string;
      is_business_call?: boolean;
      isTargetLead?: boolean;
      is_booked?: boolean;
      isBooked?: boolean;
      isLostLead?: boolean;
      lost_revenue?: number;
      potentialRevenue?: number;
      score?: number;
      summary?: string;
      leakReason?: string;
      mistakes?: unknown[];
      strengths?: unknown[];
      compactDialogue?: Array<{ speaker?: string; text?: string }>;
      follow_up_message?: string;
      telegramDraft?: string;
      transcript?: string;
    };

    const score = Math.min(10, Math.max(1, Math.round(Number(parsed.score) || 5)));
    const isBusinessCall =
      parsed.is_business_call !== undefined ? Boolean(parsed.is_business_call) : true;
    const isTargetLead = parsed.isTargetLead !== undefined ? Boolean(parsed.isTargetLead) : true;
    const isBooked =
      parsed.is_booked !== undefined
        ? Boolean(parsed.is_booked)
        : parsed.isBooked !== undefined
        ? Boolean(parsed.isBooked)
        : !Boolean(parsed.isLostLead);
    const isLostLead = isTargetLead && !isBooked ? true : Boolean(parsed.isLostLead);
    const lostRevenue =
      isBooked || !isTargetLead
        ? 0
        : Math.max(0, Math.round(Number(parsed.lost_revenue ?? parsed.potentialRevenue) || avgCheck));

    const summary = String(parsed.summary || '').trim() || 'Аудит обращения выполнен.';
    const leakReason = String(parsed.leakReason || '').trim() || summary;
    const mistakes = Array.isArray(parsed.mistakes)
      ? parsed.mistakes.map((m) => String(m || '').trim()).filter(Boolean)
      : [];
    const strengths = Array.isArray(parsed.strengths)
      ? parsed.strengths.map((s) => String(s || '').trim()).filter(Boolean)
      : [];
    const compactDialogue = Array.isArray(parsed.compactDialogue)
      ? parsed.compactDialogue.map((turn) => ({
          speaker: turn.speaker === 'Администратор' ? 'Администратор' : 'Клиент',
          text: String(turn.text || '').trim(),
        }))
      : [];
    const finalTranscript = String(parsed.transcript || rawTranscriptText || '').trim();
    const resolvedPhone = phone || extractPhoneNumber(finalTranscript) || '';
    const resolvedContactName = contactName || String(parsed.clientName || '').trim();
    const resolvedManagerName = managerName || String(parsed.adminName || '').trim();
    const isLostRevenue = Boolean(isBusinessCall && isTargetLead && !isBooked);
    const effectiveLostRevenue = isBusinessCall ? lostRevenue : 0;

    let followUpMessage = isBusinessCall
      ? String(parsed.follow_up_message || '').trim()
      : '';
    if (isLostRevenue && !followUpMessage) {
      const greetName = resolvedContactName ? `, ${resolvedContactName.split('·')[0].trim()}` : '';
      followUpMessage =
        outputLanguage === 'en'
          ? `Hello${greetName}! Thank you for contacting ${companyName}. We have open slots today and tomorrow — would you like us to reserve a convenient time for you?`
          : outputLanguage === 'hy'
          ? `Բարև Ձեզ${greetName}։ Շնորհակալություն ${companyName} դիմելու համար։ Մենք ունենք ազատ ժամեր այսօր և վաղը՝ կցանկանա՞ք ամրագրել Ձեզ հարմար ժամ։`
          : `Здравствуйте${greetName}! Вы обращались в ${companyName}. Мы подобрали удобное время для записи — подскажите, когда вам будет комфортно приехать?`;
    }

    const mistakesBlock =
      mistakes.length > 0 ? `\nОшибки: ${mistakes.slice(0, 3).join('; ')}` : '';
    const reportText =
      String(parsed.telegramDraft || '').trim() ||
      (outputLanguage === 'en'
        ? `RevCall · ${companyName}${resolvedManagerName ? ` (${resolvedManagerName})` : ''}\n${
            !isBooked ? 'Alert: Lost Lead' : score < 6 ? 'Alert: Low Call Score' : 'Booked Call Report'
          }\nClient: ${resolvedContactName || 'Not provided'} · ${resolvedPhone || 'No phone'}\nScore: ${score}/10 | Lost Revenue: ${effectiveLostRevenue} ${currencySymbol}\nSummary: ${summary}${
            mistakes.length > 0 ? `\nMistakes: ${mistakes.slice(0, 3).join('; ')}` : ''
          }`
        : outputLanguage === 'hy'
        ? `RevCall · ${companyName}${resolvedManagerName ? ` (${resolvedManagerName})` : ''}\n${
            !isBooked ? 'Ահազանգ՝ կորցրած հաճախորդ' : score < 6 ? 'Ահազանգ՝ ցածր գնահատական' : 'Հաջողված զանգի հաշվետվություն'
          }\nՀաճախորդ՝ ${resolvedContactName || 'Նշված չէ'} · ${resolvedPhone || 'Հեռախոս չկա'}\nԳնահատական՝ ${score}/10 | Կորուստ՝ ${effectiveLostRevenue} ${currencySymbol}\nԱմփոփում՝ ${summary}${
            mistakes.length > 0 ? `\nՍխալներ՝ ${mistakes.slice(0, 3).join('; ')}` : ''
          }`
        : `RevCall · ${companyName}${resolvedManagerName ? ` (${resolvedManagerName})` : ''}\n${
            !isBooked ? 'Тревога: упущен клиент' : score < 6 ? 'Тревога: низкая оценка обращения' : 'Отчет по звонку: клиент записан'
          }\nКлиент: ${resolvedContactName || 'Не указан'} · ${resolvedPhone || 'Нет номера'}\nОценка: ${score}/10 | Потери: ${effectiveLostRevenue} ${currencySymbol}\nРезюме: ${summary}${mistakesBlock}`);

    // Multi-tenant Telegram delivery: client bot token -> env global bot token fallback
    let telegramSent = false;
    const companyBotToken = String(matchedCompany?.telegram_bot_token || '').trim();
    const effectiveBotToken = companyBotToken || requestBotToken || envBotToken;
    const companyChatId = String(matchedCompany?.telegram_chat_id || '').trim();
    const shouldAlertFallback = isBusinessCall && ((isTargetLead && !isBooked) || score < 6);

    const targetChatIds = Array.from(
      new Set(
        (companyChatId
          ? isBusinessCall
            ? [companyChatId, requestChatId, adminEnvChatId]
            : []
          : shouldAlertFallback
          ? [requestChatId, adminEnvChatId]
          : []
        )
          .map((id) => id.trim())
          .filter(Boolean)
      )
    );

    if (effectiveBotToken && targetChatIds.length > 0) {
      const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(effectiveBotToken)}/sendMessage`;
      for (const targetChatId of targetChatIds) {
        try {
          const tgRes = await fetch(tgUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              chat_id: targetChatId,
              text: reportText,
            }),
          });
          const tgData = (await tgRes.json()) as { ok?: boolean };
          if (tgRes.ok && tgData.ok) {
            telegramSent = true;
          }
        } catch (tgErr) {
          console.error(`Telegram delivery error (${targetChatId}) in api/upload-call:`, tgErr);
        }
      }
    }

    // Multi-tenant WhatsApp webhook delivery (best effort, never blocks API response)
    let whatsappSent = false;
    const waUrl = String(matchedCompany?.whatsapp_api_url || '').trim();
    const waPhone = String(matchedCompany?.whatsapp_phone || '').trim();
    const waToken = String(matchedCompany?.whatsapp_token || '').trim();

    if (isBusinessCall && waUrl && waPhone && isSafeWebhookUrl(waUrl)) {
      try {
        const cleanWaDigits = waPhone.replace(/[^\d]/g, '') || waPhone;
        const waHeaders: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (waToken) {
          waHeaders.Authorization = `Bearer ${waToken}`;
        }
        const waRes = await fetch(waUrl, {
          method: 'POST',
          headers: waHeaders,
          body: JSON.stringify({
            chatId: `${cleanWaDigits}@c.us`,
            phone: waPhone,
            message: reportText,
            text: reportText,
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (waRes.ok) {
          whatsappSent = true;
        } else {
          console.error(`WhatsApp webhook returned HTTP ${waRes.status} for ${companyName}`);
        }
      } catch (waErr) {
        console.error(`WhatsApp webhook delivery error (${companyName}):`, waErr);
      }
    }

    const coreCallRecord = {
      company_name: companyName,
      phone: resolvedPhone || null,
      score,
      is_booked: isBooked,
      lost_revenue: effectiveLostRevenue,
      currency,
      summary,
      mistakes,
      telegram_sent: telegramSent,
    };

    const extendedCallRecord = {
      ...coreCallRecord,
      phone_number: resolvedPhone || null,
      contact_name: resolvedContactName || null,
      manager_name: resolvedManagerName || null,
      is_business_call: isBusinessCall,
      is_lost_revenue: isLostRevenue,
      follow_up_message: followUpMessage || null,
      follow_up_done: false,
    };

    let insertedRow: Record<string, unknown> | null = null;
    const extInsert = await supabase
      .from('calls')
      .insert([extendedCallRecord])
      .select('*')
      .single();

    if (!extInsert.error && extInsert.data) {
      insertedRow = extInsert.data as Record<string, unknown>;
    } else if (extInsert.error && isMissingColumnError(extInsert.error)) {
      const coreInsert = await supabase
        .from('calls')
        .insert([coreCallRecord])
        .select('*')
        .single();
      if (!coreInsert.error && coreInsert.data) {
        insertedRow = coreInsert.data as Record<string, unknown>;
      } else {
        const retryCore = await supabase.from('calls').insert([coreCallRecord]);
        if (retryCore.error) {
          console.error('Supabase insert error in api/upload-call:', retryCore.error);
          sendJson(res, 500, {
            success: false,
            error: `Supabase insert error: ${retryCore.error.message}`,
          });
          return;
        }
      }
    } else if (extInsert.error) {
      const retryInsert = await supabase.from('calls').insert([coreCallRecord]);
      if (retryInsert.error) {
        console.error('Supabase insert error in api/upload-call:', retryInsert.error);
        sendJson(res, 500, {
          success: false,
          error: `Supabase insert error: ${retryInsert.error.message}`,
        });
        return;
      }
    }

    let updatedQuota: { company_name: string; calls_used: number; calls_limit: number } | undefined;
    if (matchedCompany) {
      const nextCallsUsed = Number(matchedCompany.calls_used || 0) + 1;
      const { error: quotaErr } = await supabase
        .from('companies')
        .update({ calls_used: nextCallsUsed })
        .eq('id', matchedCompany.id);

      if (quotaErr) {
        console.error('Failed to increment calls_used:', quotaErr);
      } else {
        updatedQuota = {
          company_name: matchedCompany.company_name,
          calls_used: nextCallsUsed,
          calls_limit: Number(matchedCompany.calls_limit) || 0,
        };
      }
    }

    const enrichedData = {
      ...(insertedRow || coreCallRecord),
      phone_number: (insertedRow?.phone_number as string | null) ?? (resolvedPhone || null),
      contact_name: (insertedRow?.contact_name as string | null) ?? (resolvedContactName || null),
      manager_name: (insertedRow?.manager_name as string | null) ?? (resolvedManagerName || null),
      is_business_call:
        insertedRow?.is_business_call !== undefined
          ? Boolean(insertedRow.is_business_call)
          : isBusinessCall,
      is_lost_revenue:
        insertedRow?.is_lost_revenue !== undefined
          ? Boolean(insertedRow.is_lost_revenue)
          : isLostRevenue,
      follow_up_message:
        (insertedRow?.follow_up_message as string | null) ?? (followUpMessage || null),
      follow_up_done: Boolean(insertedRow?.follow_up_done),
    };

    sendJson(res, 200, {
      success: true,
      ignored: !isBusinessCall,
      is_business_call: isBusinessCall,
      is_lost_revenue: isLostRevenue,
      estimated_loss: effectiveLostRevenue,
      summary,
      follow_up_message: followUpMessage,
      phone_number: resolvedPhone,
      contact_name: resolvedContactName,
      manager_name: resolvedManagerName,
      data: enrichedData,
      telegramSent,
      whatsappSent,
      transcript: finalTranscript,
      companyQuota: updatedQuota,
      audit: {
        clientName: resolvedContactName,
        phoneNumber: resolvedPhone,
        contactName: resolvedContactName,
        managerName: resolvedManagerName,
        channel: hasAudio ? 'Звонок' : parsed.channel === 'Звонок' ? 'Звонок' : 'Переписка',
        durationOrLength:
          String(parsed.durationOrLength || '').trim() || (hasAudio ? 'Аудио' : 'Диалог'),
        serviceRequested: String(parsed.serviceRequested || '').trim(),
        adminName: resolvedManagerName,
        currency,
        isBusinessCall,
        isTargetLead,
        isBooked,
        isLostLead,
        isLostRevenue,
        potentialRevenue: effectiveLostRevenue,
        score,
        summary,
        leakReason,
        mistakes,
        strengths,
        compactDialogue,
        followUpMessage,
        followUpDone: false,
        telegramDraft: String(parsed.telegramDraft || '').trim(),
      },
    });
  } catch (error: unknown) {
    console.error('Error in api/upload-call:', error);
    const message = error instanceof Error ? error.message : 'Unexpected server error.';
    const statusCode =
      message.toLowerCase().includes('maxfilesize') ||
      message.toLowerCase().includes('content-type')
        ? 400
        : 500;
    sendJson(res, statusCode, {
      success: false,
      error: message,
    });
  } finally {
    if (tempFilePath) {
      await fs.unlink(tempFilePath).catch(() => {});
    }
  }
}
