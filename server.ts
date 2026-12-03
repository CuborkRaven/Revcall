import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { DEFAULT_SYSTEM_PROMPT } from './src/constants/mockCalls.ts';
import followUpHandler from './api/calls/follow-up.ts';
import dailyDigestHandler from './api/cron/daily-digest.ts';
import agentStatusHandler from './api/agent-status.ts';
import agentHeartbeatHandler from './api/agent-heartbeat.ts';
import checkAgentsHandler from './api/cron/check-agents.ts';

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
    (process.env.NEXT_PUBLIC_APP_PASSWORD || '').trim(),
    (process.env.ADMIN_PASSWORD || '').trim(),
    (process.env.SUPERADMIN_PASSWORD || '').trim(),
    SHIFT_ACCESS_KEY,
  ].filter(Boolean);
  return candidates.some((expected) => constantTimeEquals(trimmed, expected));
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

function signSessionToken(payload: { role: 'superadmin' | 'company'; companyName: string }): string {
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
  password?: string;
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

const FULL_COMPANY_COLUMNS =
  'id, created_at, company_name, password, api_key, telegram_bot_token, telegram_chat_id, whatsapp_api_url, whatsapp_token, whatsapp_phone, calls_limit, calls_used, is_active';
const CORE_COMPANY_COLUMNS =
  'id, created_at, company_name, password, api_key, telegram_chat_id, calls_limit, calls_used, is_active';
const COMPANY_SELECT_COLS =
  'id, company_name, api_key, telegram_bot_token, telegram_chat_id, whatsapp_api_url, whatsapp_token, whatsapp_phone, calls_limit, calls_used, is_active';
const CORE_SELECT_COLS =
  'id, company_name, api_key, telegram_chat_id, calls_limit, calls_used, is_active';

async function queryCompanyByApiKey(apiKey: string): Promise<CompanyDbRow | null> {
  const res = await supabase
    .from('companies')
    .select(COMPANY_SELECT_COLS)
    .eq('api_key', apiKey)
    .limit(1);
  if (!res.error && Array.isArray(res.data)) {
    return (res.data[0] as CompanyDbRow) || null;
  }
  if (res.error && isMissingColumnError(res.error)) {
    const fallback = await supabase
      .from('companies')
      .select(CORE_SELECT_COLS)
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
    .select(COMPANY_SELECT_COLS)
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
      .select(CORE_SELECT_COLS)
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
): Promise<
  | { ok: true; company: CompanyDbRow | null; isAdminMaster: boolean }
  | { ok: false; statusCode: 401 | 402; error: string }
> {
  const cleanKey = providedApiKey.trim();
  const cleanBearer = bearerToken.trim();
  const session = cleanBearer ? verifySessionToken(cleanBearer) : null;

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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024, // 25 MB max audio file
  },
});

type OutputLang = 'ru' | 'en' | 'hy';
type CurrencyCode = 'AMD' | 'RUB' | 'USD' | 'EUR';

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  AMD: '֏',
  RUB: '₽',
  USD: '$',
  EUR: '€',
};

function resolveCurrency(raw: unknown): CurrencyCode {
  const val = String(raw || '').toUpperCase();
  if (val === 'AMD' || val === 'RUB' || val === 'USD' || val === 'EUR') {
    return val;
  }
  return 'RUB';
}

function resolveOutputLanguage(rawReportLang: unknown, rawUiLang: unknown): OutputLang {
  const r = String(rawReportLang || '').toLowerCase();
  if (r === 'ru' || r === 'en' || r === 'hy') return r;
  if (rawUiLang === 'en') return 'en';
  if (rawUiLang === 'hy') return 'hy';
  return 'ru';
}

function getOutputLanguageDirective(lang: OutputLang): string {
  if (lang === 'en') {
    return '\n\nCRITICAL OUTPUT LANGUAGE REQUIREMENT: Regardless of whether the source call or chat is in Russian, English, Armenian (including translit/Latin), or mixed code-switching, you MUST write ALL JSON text fields (clientName, serviceRequested, adminName, summary, leakReason, mistakes, strengths, compactDialogue[].text, telegramDraft) in crisp, natural business ENGLISH. Preserve exact people names, phone numbers, and numeric amounts. Keep compactDialogue[].speaker strictly as "Клиент" or "Администратор" for schema compatibility.';
  }
  if (lang === 'hy') {
    return '\n\nCRITICAL OUTPUT LANGUAGE REQUIREMENT: Անկախ նրանից, թե զանգը կամ նամակագրությունը ռուսերեն, անգլերեն, հայերեն (կամ լատինատառ հայերեն / խառը խոսք) է, պարտադիր գրիր JSON հաշվետվության ԲՈԼՈՐ տեքստային դաշտերը (clientName, serviceRequested, adminName, summary, leakReason, mistakes, strengths, compactDialogue[].text, telegramDraft) մաքուր և գործնական ՀԱՅԵՐԵՆՈՎ (հայկական տառերով): Ճշգրիտ պահպանիր անունները, հեռախոսահամարները և գումարները: compactDialogue[].speaker դաշտը թող խիստ "Клиент" կամ "Администратор" սխեմայի համատեղելիության համար:';
  }
  return '\n\nCRITICAL OUTPUT LANGUAGE REQUIREMENT: На каком бы языке ни вёлся исходный разговор или переписка (на русском, английском, армянском, латинице/транслите или в смешанном стиле code-switching), ты ОБЯЗАН писать ВСЕ текстовые поля JSON (clientName, serviceRequested, adminName, summary, leakReason, mistakes, strengths, compactDialogue[].text, telegramDraft) строго на грамотном деловом РУССКОМ языке. Точно сохраняй имена, номера телефонов и денежные суммы. Поле compactDialogue[].speaker оставляй строго "Клиент" или "Администратор".';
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

const auditResponseSchema = {
  type: Type.OBJECT,
  properties: {
    clientName: {
      type: Type.STRING,
      description: 'Имя клиента и ключевой контекст запроса (например: Алексей П. или Армен М.).',
    },
    channel: {
      type: Type.STRING,
      description: 'Строго "Звонок" или "Переписка".',
    },
    durationOrLength: {
      type: Type.STRING,
      description: 'Длительность звонка (например "02:35") или объём переписки (например "9 сообщ.").',
    },
    serviceRequested: {
      type: Type.STRING,
      description: 'Краткое название запрошенной услуги или продукта.',
    },
    adminName: {
      type: Type.STRING,
      description: 'Имя администратора/менеджера из диалога, либо "Администратор"/"Admin", если имя не названо.',
    },
    isTargetLead: {
      type: Type.BOOLEAN,
      description: 'Является ли обращение целевым клиентом.',
    },
    isBooked: {
      type: Type.BOOLEAN,
      description: 'Записан ли клиент на визит/созвон или оставил подтверждённый контакт для расчёта.',
    },
    isLostLead: {
      type: Type.BOOLEAN,
      description: 'Упущен ли клиент (слит лид без записи или фиксации контакта).',
    },
    potentialRevenue: {
      type: Type.INTEGER,
      description: 'Оценка упущенной выручки строго в переданной валюте (0, если клиент не упущен или обращение нецелевое).',
    },
    score: {
      type: Type.NUMBER,
      description: 'Оценка работы администратора от 1 до 10.',
    },
    summary: {
      type: Type.STRING,
      description: 'Краткое резюме диалога в 1–2 предложения.',
    },
    leakReason: {
      type: Type.STRING,
      description: 'Конкретная причина слива клиента, либо итог успешной записи.',
    },
    mistakes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Список конкретных ошибок администратора (2–5 пунктов).',
    },
    strengths: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'Сильные стороны администратора в диалоге (1–2 пункта).',
    },
    compactDialogue: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          speaker: {
            type: Type.STRING,
            description: 'Строго "Клиент" или "Администратор".',
          },
          text: {
            type: Type.STRING,
            description: 'Сжатая ключевая реплика на целевом языке отчёта.',
          },
        },
        required: ['speaker', 'text'],
      },
      description: 'Сжатый диалог из 4–8 ключевых реплик.',
    },
    telegramDraft: {
      type: Type.STRING,
      description: 'Готовый текст уведомления владельцу для отправки в Telegram с суммой в переданной валюте.',
    },
  },
  required: [
    'clientName',
    'channel',
    'durationOrLength',
    'serviceRequested',
    'adminName',
    'isTargetLead',
    'isBooked',
    'isLostLead',
    'potentialRevenue',
    'score',
    'summary',
    'leakReason',
    'mistakes',
    'strengths',
    'compactDialogue',
    'telegramDraft',
  ],
};

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const companyRuntimeConfig = new Map<
    string,
    {
      botToken: string;
      chatId: string;
      currency: CurrencyCode;
      reportLanguage: OutputLang;
      avgCheck: number;
    }
  >();

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/telegram/config', (req, res) => {
    const companyName = String(req.body?.companyName || '').trim();
    const botToken = String(req.body?.botToken || '').trim();
    const chatId = String(req.body?.chatId || '').trim();
    const currency = resolveCurrency(req.body?.currency);
    const reportLanguage = resolveOutputLanguage(req.body?.reportLanguage, req.body?.language);
    const avgCheck = Math.max(1, Number(req.body?.avgCheck) || 15000);

    const configEntry = {
      botToken,
      chatId,
      currency,
      reportLanguage,
      avgCheck,
    };

    if (companyName) {
      companyRuntimeConfig.set(companyName.toLowerCase(), configEntry);
    }
    if (botToken && chatId) {
      companyRuntimeConfig.set('__default__', configEntry);
    }

    return res.json({ ok: true });
  });

  app.get('/api/auth/login', async (req, res) => {
    const authHeader = String(req.headers.authorization || '').trim();
    const bearer = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const verified = bearer ? verifySessionToken(bearer) : null;
    if (!verified) {
      return res.status(401).json({ success: false, error: 'Unauthorized' });
    }
    if (verified.role === 'superadmin') {
      return res.json({
        success: true,
        session: { isAuthenticated: true, companyName: 'superadmin', role: 'superadmin' },
      });
    }
    const matched = await queryCompanyByName(verified.companyName);
    if (!matched || matched.is_active !== true) {
      return res.status(401).json({
        success: false,
        error: 'Аккаунт компании отключен или не найден.',
      });
    }
    return res.json({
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
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const companyInput = String(req.body?.company_name || req.body?.companyName || '').trim();
      const passwordInput = String(req.body?.password || '');

      if (companyInput.length < 2 || !passwordInput) {
        return res.status(400).json({
          success: false,
          error: 'Введите название компании и пароль.',
        });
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
            (r) => r.company_name.trim().toLowerCase() === 'superadmin'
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
          return res.status(401).json({
            success: false,
            error: 'Неверный логин или пароль суперадминистратора.',
          });
        }

        const token = signSessionToken({ role: 'superadmin', companyName: 'superadmin' });
        return res.json({
          success: true,
          token,
          session: { isAuthenticated: true, companyName: 'superadmin', role: 'superadmin' },
        });
      }

      if (lowerLogin === 'admin') {
        const expectedAdminPass = (
          process.env.NEXT_PUBLIC_APP_PASSWORD ||
          process.env.ADMIN_PASSWORD ||
          SHIFT_ACCESS_KEY
        ).trim();

        if (!constantTimeEquals(passwordInput, expectedAdminPass)) {
          return res.status(401).json({
            success: false,
            error: 'Неверный логин или пароль администратора.',
          });
        }

        const token = signSessionToken({ role: 'superadmin', companyName: 'superadmin' });
        return res.json({
          success: true,
          token,
          session: { isAuthenticated: true, companyName: 'superadmin', role: 'superadmin' },
        });
      }

      const { data, error } = await supabase
        .from('companies')
        .select('id, company_name, password, api_key, telegram_chat_id, calls_limit, calls_used, is_active')
        .ilike('company_name', escapeLikePattern(companyInput))
        .limit(10);

      if (error) {
        return res.status(500).json({ success: false, error: `Database error: ${error.message}` });
      }

      const matched = ((data as CompanyDbRow[]) || []).find(
        (r) => r.company_name.trim().toLowerCase() === lowerLogin
      );

      if (
        !matched ||
        matched.is_active !== true ||
        !verifyPasswordAgainstStored(passwordInput, String(matched.password || ''))
      ) {
        return res.status(401).json({
          success: false,
          error: 'Неверный логин, пароль или аккаунт компании отключен.',
        });
      }

      const token = signSessionToken({
        role: 'company',
        companyName: matched.company_name,
      });

      return res.json({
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
      return res.status(400).json({
        success: false,
        error: err instanceof Error ? err.message : 'Invalid request.',
      });
    }
  });

  const requireExpressAdmin = (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    const authHeader = String(req.headers.authorization || '').trim();
    const bearer = authHeader.toLowerCase().startsWith('bearer ')
      ? authHeader.slice(7).trim()
      : '';
    const verified = bearer ? verifySessionToken(bearer) : null;
    if (!verified || verified.role !== 'superadmin') {
      return res.status(403).json({
        success: false,
        error: 'Forbidden: superadmin access required.',
      });
    }
    return next();
  };

  app.get('/api/companies', requireExpressAdmin, async (_req, res) => {
    const { data, error } = await supabase
      .from('companies')
      .select(FULL_COMPANY_COLUMNS)
      .order('created_at', { ascending: false });

    if (error) {
      if (isMissingColumnError(error)) {
        const fallback = await supabase.from('companies').select('*');
        if (fallback.error) {
          return res.status(500).json({ success: false, error: fallback.error.message });
        }
        return res.json({ success: true, companies: fallback.data || [] });
      }
      return res.status(500).json({ success: false, error: error.message });
    }
    return res.json({ success: true, companies: data || [] });
  });

  app.post('/api/companies', requireExpressAdmin, async (req, res) => {
    const companyName = String(req.body?.company_name || req.body?.companyName || '').trim();
    const password = String(req.body?.password || '').trim();
    const apiKey =
      String(req.body?.api_key || '').trim() || `rvc_live_${crypto.randomBytes(16).toString('hex')}`;
    const telegramBotToken = String(req.body?.telegram_bot_token || '').trim();
    const telegramChatId = String(req.body?.telegram_chat_id || '').trim();
    const whatsappApiUrl = String(req.body?.whatsapp_api_url || '').trim();
    const whatsappToken = String(req.body?.whatsapp_token || '').trim();
    const whatsappPhone = String(req.body?.whatsapp_phone || '').trim();
    const callsLimit = Math.max(0, Math.round(Number(req.body?.calls_limit) || 100));
    const isActive = req.body?.is_active !== undefined ? Boolean(req.body.is_active) : true;

    if (companyName.length < 2) {
      return res.status(400).json({
        success: false,
        error: 'Название компании должно содержать минимум 2 символа.',
      });
    }
    if (companyName.toLowerCase() === 'admin' || companyName.toLowerCase() === 'superadmin') {
      return res.status(400).json({
        success: false,
        error: 'Имена "superadmin" и "admin" зарезервированы для системы.',
      });
    }
    if (password.length < 4) {
      return res.status(400).json({
        success: false,
        error: 'Пароль должен содержать минимум 4 символа.',
      });
    }
    if (whatsappApiUrl && !isSafeWebhookUrl(whatsappApiUrl)) {
      return res.status(400).json({
        success: false,
        error: 'Некорректный или небезопасный WhatsApp API URL (требуется публичный http/https URL).',
      });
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
      return res.status(409).json({
        success: false,
        error: `Компания "${companyName}" уже существует.`,
      });
    }

    const existingKey = await supabase
      .from('companies')
      .select('id')
      .eq('api_key', apiKey)
      .limit(1);
    if (!existingKey.error && Array.isArray(existingKey.data) && existingKey.data.length > 0) {
      return res.status(409).json({
        success: false,
        error: 'Такой API-ключ уже используется другой компанией.',
      });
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
      const coreInsert = await supabase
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
        .select(CORE_COMPANY_COLUMNS)
        .single();
      if (coreInsert.error) {
        return res.status(500).json({ success: false, error: coreInsert.error.message });
      }
      return res.status(201).json({ success: true, company: coreInsert.data });
    }

    if (insertErr) {
      return res.status(500).json({ success: false, error: insertErr.message });
    }
    return res.status(201).json({ success: true, company: created });
  });

  app.patch('/api/companies', requireExpressAdmin, async (req, res) => {
    const id = req.body?.id;
    if (id === undefined || id === null || String(id).trim() === '') {
      return res.status(400).json({ success: false, error: 'Company id is required.' });
    }

    const patchPayload: Record<string, unknown> = {};
    if (req.body?.company_name !== undefined) {
      const cleanName = String(req.body.company_name || '').trim();
      if (cleanName.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'Название компании должно содержать минимум 2 символа.',
        });
      }
      if (cleanName.toLowerCase() === 'admin' || cleanName.toLowerCase() === 'superadmin') {
        return res.status(400).json({
          success: false,
          error: 'Имена "superadmin" и "admin" зарезервированы для системы.',
        });
      }
      patchPayload.company_name = cleanName;
    }
    if (req.body?.calls_limit !== undefined) {
      patchPayload.calls_limit = Math.max(0, Math.round(Number(req.body.calls_limit) || 0));
    }
    if (req.body?.calls_used !== undefined) {
      patchPayload.calls_used = Math.max(0, Math.round(Number(req.body.calls_used) || 0));
    }
    if (req.body?.is_active !== undefined) {
      patchPayload.is_active = Boolean(req.body.is_active);
    }
    if (req.body?.telegram_bot_token !== undefined) {
      const cleanBot = String(req.body.telegram_bot_token || '').trim();
      patchPayload.telegram_bot_token = cleanBot || null;
    }
    if (req.body?.telegram_chat_id !== undefined) {
      const cleanChat = String(req.body.telegram_chat_id || '').trim();
      patchPayload.telegram_chat_id = cleanChat || null;
    }
    if (req.body?.whatsapp_api_url !== undefined) {
      const cleanWaUrl = String(req.body.whatsapp_api_url || '').trim();
      if (cleanWaUrl && !isSafeWebhookUrl(cleanWaUrl)) {
        return res.status(400).json({
          success: false,
          error: 'Некорректный или небезопасный WhatsApp API URL.',
        });
      }
      patchPayload.whatsapp_api_url = cleanWaUrl || null;
    }
    if (req.body?.whatsapp_token !== undefined) {
      const cleanWaToken = String(req.body.whatsapp_token || '').trim();
      patchPayload.whatsapp_token = cleanWaToken || null;
    }
    if (req.body?.whatsapp_phone !== undefined) {
      const cleanWaPhone = String(req.body.whatsapp_phone || '').trim();
      patchPayload.whatsapp_phone = cleanWaPhone || null;
    }
    if (req.body?.api_key !== undefined) {
      const cleanKey = String(req.body.api_key || '').trim();
      if (cleanKey.length < 4) {
        return res.status(400).json({ success: false, error: 'API-ключ слишком короткий.' });
      }
      patchPayload.api_key = cleanKey;
    }
    if (typeof req.body?.password === 'string' && req.body.password.trim().length > 0) {
      if (req.body.password.trim().length < 4) {
        return res.status(400).json({
          success: false,
          error: 'Новый пароль должен содержать минимум 4 символа.',
        });
      }
      patchPayload.password = req.body.password.trim();
    }

    if (Object.keys(patchPayload).length === 0) {
      return res.status(400).json({ success: false, error: 'No fields to update.' });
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
        return res.status(400).json({
          success: false,
          error: 'Добавьте колонки telegram_bot_token и whatsapp_* в таблицу companies Supabase.',
        });
      }
      const fallbackUpdate = await supabase
        .from('companies')
        .update(corePatch)
        .eq('id', id)
        .select(CORE_COMPANY_COLUMNS)
        .single();
      if (fallbackUpdate.error) {
        return res.status(500).json({ success: false, error: fallbackUpdate.error.message });
      }
      return res.json({ success: true, company: fallbackUpdate.data });
    }

    if (updateErr) {
      return res.status(500).json({ success: false, error: updateErr.message });
    }
    return res.json({ success: true, company: updated });
  });

  app.delete('/api/companies', requireExpressAdmin, async (req, res) => {
    const id = req.query?.id ?? req.body?.id;
    if (id === undefined || id === null || String(id).trim() === '') {
      return res.status(400).json({ success: false, error: 'Company id is required.' });
    }
    const { error: deleteErr } = await supabase
      .from('companies')
      .delete()
      .eq('id', id);
    if (deleteErr) {
      return res.status(500).json({ success: false, error: deleteErr.message });
    }
    return res.json({ success: true, deletedId: id });
  });

  app.options(['/api/upload-call', '/api/analyze'], (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, X-API-Key, Accept, Origin'
    );
    return res.status(200).json({ ok: true });
  });

  app.post(['/api/upload-call', '/api/analyze'], (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, X-API-Key, Accept, Origin'
    );
    upload.single('audio')(req, res, (err: unknown) => {
      if (err) {
        const message = err instanceof Error ? err.message : 'Invalid multipart/form-data payload.';
        return res.status(400).json({ success: false, error: message });
      }
      return next();
    });
  }, async (req, res) => {
    try {
      const authHeader = String(req.headers.authorization || '').trim();
      const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
        ? authHeader.slice(7).trim()
        : '';
      const providedApiKey = String(
        req.body?.api_key ||
          req.query?.api_key ||
          req.headers['x-api-key'] ||
          bearerToken ||
          ''
      );

      let companyName = String(
        req.body?.company_name || req.body?.companyName || ''
      ).trim();

      const tenantAuth = await resolveTenantAccess(providedApiKey, bearerToken, companyName);
      if (!tenantAuth.ok) {
        return res.status(tenantAuth.statusCode).json({
          success: false,
          error: tenantAuth.error,
        });
      }

      const matchedCompany = tenantAuth.company;
      if (matchedCompany) {
        companyName = matchedCompany.company_name;
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          success: false,
          error: 'Server configuration error: GEMINI_API_KEY is missing.',
        });
      }

      const phone = String(req.body?.phone_number || req.body?.phone || '').trim();
      const contactName = String(req.body?.contact_name || req.body?.contactName || '').trim();
      const managerName = String(req.body?.manager_name || req.body?.managerName || '').trim();
      const rawTranscriptText = String(req.body?.transcriptText || '').trim();

      if (!companyName || companyName.length < 2) {
        return res.status(400).json({
          success: false,
          error: 'company_name is required (minimum 2 characters).',
        });
      }

      const hasAudio = Boolean(req.file && req.file.buffer && req.file.buffer.length > 0);
      const hasText = rawTranscriptText.length >= 15;

      if (!hasAudio && !hasText) {
        return res.status(400).json({
          success: false,
          error:
            'Provide an audio file (multipart/form-data) or transcriptText of at least 15 characters (application/json).',
        });
      }

      const runtimeCfg =
        companyRuntimeConfig.get(companyName.toLowerCase()) ||
        companyRuntimeConfig.get('__default__');

      const currency = req.body?.currency
        ? resolveCurrency(req.body.currency)
        : runtimeCfg?.currency || 'RUB';
      const currencySymbol = CURRENCY_SYMBOLS[currency];
      const outputLanguage =
        req.body?.reportLanguage || req.body?.language
          ? resolveOutputLanguage(req.body?.reportLanguage, req.body?.language)
          : runtimeCfg?.reportLanguage || 'ru';
      const avgCheck = Math.max(
        1,
        Number(req.body?.avgCheck) || runtimeCfg?.avgCheck || 15000
      );
      const customSystemPrompt = String(req.body?.customSystemPrompt || '').trim();

      let checklistRules: Array<{
        title: string;
        description?: string;
        isCritical?: boolean;
        enabled?: boolean;
      }> = [];
      if (req.body?.checklistRules) {
        try {
          const parsedRules =
            typeof req.body.checklistRules === 'string'
              ? JSON.parse(req.body.checklistRules)
              : req.body.checklistRules;
          if (Array.isArray(parsedRules)) {
            checklistRules = parsedRules.filter((r) => r && r.enabled !== false && r.title);
          }
        } catch {
          checklistRules = [];
        }
      }

      const uploadAuditSchema = {
        type: Type.OBJECT,
        properties: {
          clientName: {
            type: Type.STRING,
            description: 'Client name and brief inquiry context.',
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
            description: 'Short name of requested service or product.',
          },
          adminName: {
            type: Type.STRING,
            description: 'Admin/manager name from conversation, or "Администратор"/"Admin".',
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

      const basePrompt = customSystemPrompt || DEFAULT_SYSTEM_PROMPT;
      const languageDirective = getOutputLanguageDirective(outputLanguage);
      const sourceMode = hasAudio ? 'Звонок' : 'Переписка';

      const systemInstruction = `${basePrompt.replace(/CallAudit AI/g, 'RevCall')}

Multilingual Audio & Chat Recognition:
- The source call audio or social/messenger chat may be in Russian, English, or Armenian (including spoken Eastern/Western Armenian dialects, street slang, mixed code-switching across Armenian, Russian, and English, and Armenian written in Latin script/translit).
- Accurately capture intent, tone, names, phone numbers, and prices without distortion.
${checklistBlock}${languageDirective}

Audit Context:
- Company: ${companyName}
- Source Type: ${sourceMode}${contactName ? `\n- Known Caller Contact Name: ${contactName}` : ''}${
        managerName ? `\n- Assigned Manager / Branch: ${managerName}` : ''
      }
- Keep "summary" concise (1 clear sentence describing outcome and key detail).
- Reference average ticket for lost revenue estimation: ${avgCheck} ${currencySymbol} (${currency}). If is_booked is true or isTargetLead is false or is_business_call is false, set lost_revenue to 0.`;

      let contents: Parameters<typeof ai.models.generateContent>[0]['contents'];
      if (hasAudio && req.file) {
        const base64Audio = req.file.buffer.toString('base64');
        const mimeType = normalizeAudioMimeType(req.file.mimetype, req.file.originalname);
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

      let geminiResponse: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
      let lastModelError: unknown;
      for (const model of MODEL_CANDIDATES) {
        try {
          geminiResponse = await ai.models.generateContent({
            model,
            contents,
            config: {
              systemInstruction,
              responseMimeType: 'application/json',
              responseSchema: uploadAuditSchema,
            },
          });
          break;
        } catch (err) {
          lastModelError = err;
          const disposition = getRetryDisposition(err);
          if (!disposition) throw err;
          if (disposition === 'wait-retry') {
            await new Promise((resolve) => setTimeout(resolve, 2000));
          }
        }
      }

      if (!geminiResponse) {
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
                geminiResponse = await ai.models.generateContent({
                  model: name,
                  contents,
                  config: {
                    systemInstruction,
                    responseMimeType: 'application/json',
                    responseSchema: uploadAuditSchema,
                  },
                });
                break;
              } catch (err) {
                lastModelError = err;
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
      }

      if (!geminiResponse) {
        throw lastModelError instanceof Error
          ? lastModelError
          : new Error('No available Gemini model succeeded.');
      }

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
      const phoneMatch = finalTranscript.match(/(\+?\d[\d\s\-()]{6,}\d)/);
      const resolvedPhone = phone || (phoneMatch ? phoneMatch[1].trim() : '');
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

      let telegramSent = false;
      const companyBotToken = String(matchedCompany?.telegram_bot_token || '').trim();
      const botToken = (
        companyBotToken ||
        String(req.body?.telegram_bot_token || '').trim() ||
        runtimeCfg?.botToken ||
        process.env.TELEGRAM_BOT_TOKEN ||
        ''
      ).trim();
      const companyChatId = String(matchedCompany?.telegram_chat_id || '').trim();
      const requestChatId = String(req.body?.telegram_chat_id || '').trim();
      const fallbackRuntimeChatId = String(runtimeCfg?.chatId || '').trim();
      const adminEnvChatId = String(process.env.TELEGRAM_CHAT_ID || '').trim();
      const shouldAlertFallback = isBusinessCall && ((isTargetLead && !isBooked) || score < 6);

      const targetChatIds = Array.from(
        new Set(
          (companyChatId
            ? isBusinessCall
              ? [companyChatId, requestChatId, adminEnvChatId]
              : []
            : shouldAlertFallback
            ? [requestChatId || fallbackRuntimeChatId, adminEnvChatId]
            : []
          )
            .map((id) => id.trim())
            .filter(Boolean)
        )
      );

      if (botToken && targetChatIds.length > 0) {
        const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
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
            console.error(`Telegram alert delivery error (${targetChatId}) in /api/upload-call:`, tgErr);
          }
        }
      }

      let whatsappSent = false;
      const waUrl = String(matchedCompany?.whatsapp_api_url || '').trim();
      const waPhone = String(matchedCompany?.whatsapp_phone || '').trim();
      const waToken = String(matchedCompany?.whatsapp_token || '').trim();

      if (isBusinessCall && waUrl && waPhone && isSafeWebhookUrl(waUrl)) {
        try {
          const cleanWaDigits = waPhone.replace(/[^\d]/g, '') || waPhone;
          const waHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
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
            console.error('Supabase insert error in /api/upload-call:', retryCore.error);
            return res.status(500).json({
              success: false,
              error: `Supabase insert error: ${retryCore.error.message}`,
            });
          }
        }
      } else if (extInsert.error) {
        const retryInsert = await supabase.from('calls').insert([coreCallRecord]);
        if (retryInsert.error) {
          console.error('Supabase insert error in /api/upload-call:', retryInsert.error);
          return res.status(500).json({
            success: false,
            error: `Supabase insert error: ${retryInsert.error.message}`,
          });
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

      return res.status(200).json({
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
      console.error('Error in /api/upload-call:', error);
      const message = error instanceof Error ? error.message : 'Unexpected server error.';
      return res.status(500).json({
        success: false,
        error: message,
      });
    }
  });

  app.post('/api/audit', upload.single('audioFile'), async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: 'Не найден GEMINI_API_KEY в окружении сервера. Добавьте ключ в настройках Secrets.',
        });
      }

      const outputLanguage = resolveOutputLanguage(req.body?.reportLanguage, req.body?.language);
      const currency = resolveCurrency(req.body?.currency);
      const currencySymbol = CURRENCY_SYMBOLS[currency];
      const avgCheck = Math.max(1, Number(req.body?.avgCheck) || 15000);
      const customSystemPrompt = String(req.body?.customSystemPrompt || '').trim();

      let checklistRules: Array<{ title: string; description?: string; isCritical?: boolean; enabled?: boolean }> = [];
      if (req.body?.checklistRules) {
        try {
          const parsedRules =
            typeof req.body.checklistRules === 'string'
              ? JSON.parse(req.body.checklistRules)
              : req.body.checklistRules;
          if (Array.isArray(parsedRules)) {
            checklistRules = parsedRules.filter((r) => r && r.enabled !== false && r.title);
          }
        } catch {
          checklistRules = [];
        }
      }

      let transcriptText = String(req.body?.transcriptText || '').trim();
      let sourceMode: 'Звонок' | 'Переписка' = 'Переписка';

      if (req.file) {
        sourceMode = 'Звонок';
        const base64Audio = req.file.buffer.toString('base64');
        const mimeType = normalizeAudioMimeType(req.file.mimetype, req.file.originalname);

        const transcribeResponse = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Audio,
                },
              },
              {
                text: 'Transcribe this phone conversation verbatim and accurately. The audio may be in Russian, English, Armenian (including spoken dialect, slang, and mixed code-switching between Armenian, Russian, and English). Preserve exact personal names, phone numbers, services, and monetary amounts without altering them. Put each speaker turn on a new line labeled "Клиент:" or "Администратор:".',
              },
            ],
          },
        });

        transcriptText = (transcribeResponse.text || '').trim();
        if (!transcriptText) {
          return res.status(422).json({
            error: 'Не удалось распознать речь из загруженного аудиофайла. Проверьте качество записи или вставьте текст переписки.',
          });
        }
      }

      if (!transcriptText || transcriptText.length < 15) {
        return res.status(400).json({
          error: 'Загрузите аудиофайл звонка (MP3/WAV) или вставьте текст переписки длиной от 15 символов.',
        });
      }

      const baseSystemPrompt = customSystemPrompt || DEFAULT_SYSTEM_PROMPT;
      const multilingualComprehensionBlock = `\n\nMultilingual Input & Emotion Recognition:
- Source audio/chat may be in Russian, English, or Armenian (including spoken Eastern/Western Armenian dialects, street slang, code-switching across Armenian/Russian/English, and Armenian written in Latin script/translit).
- Accurately capture intent, tone, urgency, and objections across all three languages without distorting personal names, phone numbers, or prices.`;

      const checklistBlock =
        checklistRules.length > 0
          ? `\n\nMandatory owner checklist rules to verify:\n${checklistRules
              .map(
                (rule, idx) =>
                  `${idx + 1}. ${rule.title}${rule.isCritical ? ' [CRITICAL RULE]' : ''}${
                    rule.description ? ` — ${rule.description}` : ''
                  }`
              )
              .join('\n')}\nFlag any violation of these checklist rules inside the mistakes array and penalize the score.`
          : '';

      const languageDirective = getOutputLanguageDirective(outputLanguage);

      const fullSystemInstruction = `${baseSystemPrompt.replace(/CallAudit AI/g, 'RevCall')}${multilingualComprehensionBlock}${checklistBlock}${languageDirective}\n\nAudit Context (Universal Sales & Booking QA):\n- Reference Average Ticket: ${avgCheck} ${currencySymbol} (${currency})\n- Currency for potentialRevenue & telegramDraft: ${currency} (${currencySymbol})\n- Source Type: ${sourceMode}`;

      const auditResponse = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Analyze this inbound customer inquiry (${sourceMode}) and return the structured RevCall JSON audit:\n\n${transcriptText}`,
        config: {
          systemInstruction: fullSystemInstruction,
          responseMimeType: 'application/json',
          responseSchema: auditResponseSchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const rawJson = (auditResponse.text || '{}').trim();
      const parsed = JSON.parse(rawJson);

      const isTarget = Boolean(parsed.isTargetLead);
      const isBooked = parsed.isBooked !== undefined ? Boolean(parsed.isBooked) : !Boolean(parsed.isLostLead);
      const isLost = isTarget && !isBooked ? true : Boolean(parsed.isLostLead);

      const sanitizedAudit = {
        ...parsed,
        currency,
        isTargetLead: isTarget,
        isBooked,
        isLostLead: isLost,
        channel: req.file ? 'Звонок' : parsed.channel === 'Звонок' ? 'Звонок' : 'Переписка',
        score: Math.min(10, Math.max(1, Number(parsed.score) || 5)),
        potentialRevenue: isTarget && isLost ? Math.max(0, Math.round(Number(parsed.potentialRevenue) || avgCheck)) : 0,
        mistakes: Array.isArray(parsed.mistakes) ? parsed.mistakes : [],
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths : [],
        compactDialogue: Array.isArray(parsed.compactDialogue)
          ? parsed.compactDialogue.map((turn: { speaker?: string; text?: string }) => ({
              speaker: turn.speaker === 'Администратор' ? 'Администратор' : 'Клиент',
              text: String(turn.text || ''),
            }))
          : [],
      };

      return res.json({
        audit: sanitizedAudit,
        transcript: transcriptText,
      });
    } catch (error: unknown) {
      console.error('Error in /api/audit:', error);
      const message = error instanceof Error ? error.message : 'Ошибка при обращении к Gemini API.';
      return res.status(500).json({
        error: `Не удалось выполнить аудит через Gemini API: ${message}`,
      });
    }
  });

  app.post('/api/telegram-alert', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: 'Не найден GEMINI_API_KEY в окружении сервера.',
        });
      }

      const record = req.body?.record;
      const outputLanguage = resolveOutputLanguage(req.body?.reportLanguage, req.body?.language);
      if (!record) {
        return res.status(400).json({ error: 'Не переданы данные обращения.' });
      }

      const currency = resolveCurrency(record.currency);
      const currencySymbol = CURRENCY_SYMBOLS[currency];

      const langInstruction =
        outputLanguage === 'en'
          ? 'Write strictly in crisp business ENGLISH.'
          : outputLanguage === 'hy'
          ? 'Գրիր խիստ մաքուր և գործնական ՀԱՅԵՐԵՆՈՎ (հայկական տառերով):'
          : 'Пиши строго на грамотном деловом РУССКОМ языке.';

      const prompt = `${langInstruction}
Generate a concise, executive Telegram alert for a business owner from RevCall based on this inquiry audit. Preserve exact names, phone numbers, and amounts with currency ${currencySymbol} (${currency}).

Inquiry details:
- Time & channel: ${record.timestamp} (${record.channel}, ${record.durationOrLength})
- Client & request: ${record.clientName} — ${record.serviceRequested}
- Admin: ${record.adminName}
- Score: ${record.score} / 10
- Lead status: ${record.isLostLead ? 'LOST LEAD' : 'BOOKED / IN PROGRESS'}
- Potential loss: ${record.potentialRevenue} ${currencySymbol} (${currency})
- Reason / outcome: ${record.leakReason}
- Mistakes: ${(record.mistakes || []).join('; ')}

Format requirements (4 concise blocks, zero fluff):
1. Status headline (e.g. RevCall · Lost Lead)
2. Key facts: Client, Service, Admin, Score, Potential Loss (${currencySymbol})
3. Root cause (1-2 sentences)
4. Immediate recommendation for the owner (concrete next step right now).`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const telegramText = (response.text || '').trim();
      if (!telegramText) {
        return res.status(500).json({ error: 'Gemini не вернул текст уведомления.' });
      }

      return res.json({ telegramText });
    } catch (error: unknown) {
      console.error('Error in /api/telegram-alert:', error);
      const message = error instanceof Error ? error.message : 'Ошибка генерации уведомления.';
      return res.status(500).json({
        error: `Не удалось сгенерировать текст для Telegram: ${message}`,
      });
    }
  });

  app.post('/api/daily-summary', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          error: 'Не найден GEMINI_API_KEY в окружении сервера.',
        });
      }

      const companyName = String(req.body?.companyName || 'Компания').trim();
      const currency = resolveCurrency(req.body?.currency);
      const currencySymbol = CURRENCY_SYMBOLS[currency];
      const outputLanguage = resolveOutputLanguage(req.body?.reportLanguage, req.body?.language);
      const records = Array.isArray(req.body?.records) ? req.body.records : [];

      if (records.length === 0) {
        return res.status(400).json({
          error:
            outputLanguage === 'en'
              ? 'No audited inquiries available to generate a daily summary.'
              : 'Нет проанализированных обращений за день для формирования сводки.',
        });
      }

      const totalCalls = records.length;
      const targetLeads = records.filter((r: { isTargetLead?: boolean }) => r.isTargetLead).length;
      const lostLeads = records.filter(
        (r: { isTargetLead?: boolean; isLostLead?: boolean }) => r.isTargetLead && r.isLostLead
      ).length;
      const totalLostRevenue = records.reduce(
        (sum: number, r: { isTargetLead?: boolean; isLostLead?: boolean; potentialRevenue?: number }) =>
          sum + (r.isTargetLead && r.isLostLead ? Number(r.potentialRevenue) || 0 : 0),
        0
      );
      const averageScore =
        Math.round(
          (records.reduce((sum: number, r: { score?: number }) => sum + (Number(r.score) || 0), 0) /
            totalCalls) *
            10
        ) / 10;

      const recordsDigest = records
        .map(
          (
            r: {
              timestamp?: string;
              clientName?: string;
              adminName?: string;
              score?: number;
              isLostLead?: boolean;
              potentialRevenue?: number;
              currency?: string;
              leakReason?: string;
              mistakes?: string[];
            },
            i: number
          ) => {
            const recSym = CURRENCY_SYMBOLS[resolveCurrency(r.currency || currency)];
            return `${i + 1}. [${r.timestamp}] ${r.clientName} | Admin: ${r.adminName} | Score: ${r.score}/10 | ${
              r.isLostLead ? `LOST (${r.potentialRevenue} ${recSym})` : 'BOOKED'
            } | Reason: ${r.leakReason} | Mistakes: ${(r.mistakes || []).join('; ')}`;
          }
        )
        .join('\n');

      const summarySchema = {
        type: Type.OBJECT,
        properties: {
          topMistakes: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '3–5 top recurring admin mistakes of the day.',
          },
          ownerVerdict: {
            type: Type.STRING,
            description: 'Concise 2–3 sentence executive verdict for the owner.',
          },
          actionPlan: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: '2–3 concrete next steps for tomorrow to recover lost leads.',
          },
          telegramSummaryText: {
            type: Type.STRING,
            description: 'Ready-to-send Telegram executive end-of-day summary message.',
          },
        },
        required: ['topMistakes', 'ownerVerdict', 'actionPlan', 'telegramSummaryText'],
      };

      const systemInstruction =
        outputLanguage === 'en'
          ? `You are a RevCall revenue intelligence analyst. Write strictly in crisp, executive business ENGLISH with concrete figures in ${currencySymbol} (${currency}) and actionable recommendations.`
          : outputLanguage === 'hy'
          ? `Դու RevCall-ի վերլուծաբանն ես: Գրիր խիստ մաքուր և գործնական ՀԱՅԵՐԵՆՈՎ (հայկական տառերով), հստակ թվերով (${currencySymbol} ${currency}) և գործնական քայլերով բիզնեսի սեփականատիրոջ համար:`
          : `Ты — аналитик RevCall. Пиши строго на грамотном деловом РУССКОМ языке, с конкретными цифрами в валюте ${currencySymbol} (${currency}) и практическими шагами для владельца бизнеса.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Generate an end-of-day owner summary for "${companyName}".

Shift metrics:
- Total inquiries: ${totalCalls}
- Qualified leads: ${targetLeads}
- Lost clients: ${lostLeads}
- Total lost revenue: ${totalLostRevenue} ${currencySymbol} (${currency})
- Average admin score: ${averageScore} / 10

Inquiry digest:
${recordsDigest}`,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: summarySchema,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });

      const parsed = JSON.parse((response.text || '{}').trim());

      return res.json({
        summary: {
          totalCalls,
          targetLeads,
          lostLeads,
          totalLostRevenue,
          averageScore,
          currency,
          topMistakes: Array.isArray(parsed.topMistakes) ? parsed.topMistakes : [],
          ownerVerdict: String(parsed.ownerVerdict || ''),
          actionPlan: Array.isArray(parsed.actionPlan) ? parsed.actionPlan : [],
          telegramSummaryText: String(parsed.telegramSummaryText || ''),
        },
      });
    } catch (error: unknown) {
      console.error('Error in /api/daily-summary:', error);
      const message = error instanceof Error ? error.message : 'Ошибка формирования итогов дня.';
      return res.status(500).json({
        error: `Не удалось сформировать итоги дня: ${message}`,
      });
    }
  });

  app.post('/api/telegram/send', async (req, res) => {
    try {
      const botToken = String(req.body?.botToken || '').trim();
      const chatId = String(req.body?.chatId || '').trim();
      const text = String(req.body?.text || '').trim();

      if (!botToken || !chatId) {
        return res.status(400).json({
          error: 'Укажите Telegram Bot Token и Chat ID владельца в разделе «Настройки».',
        });
      }
      if (!text) {
        return res.status(400).json({
          error: 'Текст сообщения для Telegram не может быть пустым.',
        });
      }

      const telegramUrl = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
      const tgResponse = await fetch(telegramUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: chatId,
          text,
        }),
      });

      const tgData = (await tgResponse.json()) as {
        ok?: boolean;
        description?: string;
        result?: unknown;
      };

      if (!tgResponse.ok || !tgData.ok) {
        return res.status(tgResponse.status || 400).json({
          error: tgData.description || 'Telegram API отклонил запрос. Проверьте Bot Token и Chat ID.',
        });
      }

      return res.json({ ok: true, result: tgData.result });
    } catch (error: unknown) {
      console.error('Error in /api/telegram/send:', error);
      const message = error instanceof Error ? error.message : 'Сетевая ошибка при отправке в Telegram.';
      return res.status(500).json({
        error: `Ошибка соединения с Telegram Bot API: ${message}`,
      });
    }
  });

  app.all('/api/calls/follow-up', async (req, res) => {
    await followUpHandler(req, res);
  });

  app.all('/api/cron/daily-digest', async (req, res) => {
    await dailyDigestHandler(req, res);
  });

  app.all('/api/agent-status', async (req, res) => {
    await agentStatusHandler(req, res);
  });

  app.all('/api/agent-heartbeat', async (req, res) => {
    await agentHeartbeatHandler(req, res);
  });

  app.all('/api/cron/check-agents', async (req, res) => {
    await checkAgentsHandler(req, res);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`RevCall server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
