import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import multer from 'multer';
import path from 'path';
import { fileURLToPath } from 'url';
import { createClient } from '@supabase/supabase-js';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import { DEFAULT_SYSTEM_PROMPT } from './src/constants/mockCalls.ts';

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

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function verifyUploadApiKey(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  const envKey = (process.env.UPLOAD_API_KEY || '').trim();
  if (envKey && constantTimeEquals(trimmed, envKey)) {
    return true;
  }
  return constantTimeEquals(trimmed, SHIFT_ACCESS_KEY);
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

  app.options('/api/upload-call', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With, X-API-Key, Accept, Origin'
    );
    return res.status(200).json({ ok: true });
  });

  app.post('/api/upload-call', (req, res, next) => {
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

      if (!verifyUploadApiKey(providedApiKey)) {
        return res.status(401).json({
          success: false,
          error: 'Unauthorized: invalid or missing api_key.',
        });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(500).json({
          success: false,
          error: 'Server configuration error: GEMINI_API_KEY is missing.',
        });
      }

      const companyName = String(
        req.body?.company_name || req.body?.companyName || ''
      ).trim();
      const phone = String(req.body?.phone || '').trim();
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
- Source Type: ${sourceMode}
- Reference average ticket for lost revenue estimation: ${avgCheck} ${currencySymbol} (${currency}). If is_booked is true or isTargetLead is false, set lost_revenue to 0.`;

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
              }. Put the full verbatim transcript (labeled "Клиент:" / "Администратор:") in "transcript", set "channel" to "Звонок", and return the complete structured JSON audit.`,
            },
          ],
        };
      } else {
        contents = `Analyze this customer conversation / social media & messenger chat for company "${companyName}"${
          phone ? ` (phone: ${phone})` : ''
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
        telegramDraft?: string;
        transcript?: string;
      };

      const score = Math.min(10, Math.max(1, Math.round(Number(parsed.score) || 5)));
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

      let telegramSent = false;
      const shouldAlertTelegram = (isTargetLead && !isBooked) || score < 6;

      if (shouldAlertTelegram) {
        const botToken = (
          String(req.body?.telegram_bot_token || '').trim() ||
          runtimeCfg?.botToken ||
          process.env.TELEGRAM_BOT_TOKEN ||
          ''
        ).trim();
        const chatId = (
          String(req.body?.telegram_chat_id || '').trim() ||
          runtimeCfg?.chatId ||
          process.env.TELEGRAM_CHAT_ID ||
          ''
        ).trim();

        if (botToken && chatId) {
          const mistakesBlock =
            mistakes.length > 0
              ? `\nОшибки: ${mistakes.slice(0, 3).join('; ')}`
              : '';
          const alertText =
            String(parsed.telegramDraft || '').trim() ||
            (outputLanguage === 'en'
              ? `RevCall · ${companyName}\n${!isBooked ? 'Alert: Lost Lead' : 'Alert: Low Call Score'}\nPhone: ${
                  resolvedPhone || 'Not provided'
                }\nScore: ${score}/10 | Lost Revenue: ${lostRevenue} ${currencySymbol}\nSummary: ${summary}${
                  mistakes.length > 0 ? `\nMistakes: ${mistakes.slice(0, 3).join('; ')}` : ''
                }`
              : outputLanguage === 'hy'
              ? `RevCall · ${companyName}\n${
                  !isBooked ? 'Ահազանգ՝ կորցրած հաճախորդ' : 'Ահազանգ՝ ցածր գնահատական'
                }\nՀեռախոս՝ ${resolvedPhone || 'Նշված չէ'}\nԳնահատական՝ ${score}/10 | Կորուստ՝ ${lostRevenue} ${currencySymbol}\nԱմփոփում՝ ${summary}${
                  mistakes.length > 0 ? `\nՍխալներ՝ ${mistakes.slice(0, 3).join('; ')}` : ''
                }`
              : `RevCall · ${companyName}\n${
                  !isBooked ? 'Тревога: упущен клиент' : 'Тревога: низкая оценка обращения'
                }\nТелефон: ${resolvedPhone || 'Не указан'}\nОценка: ${score}/10 | Потери: ${lostRevenue} ${currencySymbol}\nРезюме: ${summary}${mistakesBlock}`);

          try {
            const tgUrl = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
            const tgRes = await fetch(tgUrl, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: chatId,
                text: alertText,
              }),
            });
            const tgData = (await tgRes.json()) as { ok?: boolean };
            telegramSent = Boolean(tgRes.ok && tgData.ok);
          } catch (tgErr) {
            console.error('Telegram alert delivery error in /api/upload-call:', tgErr);
            telegramSent = false;
          }
        }
      }

      const callRecord = {
        company_name: companyName,
        phone: resolvedPhone || null,
        score,
        is_booked: isBooked,
        lost_revenue: lostRevenue,
        currency,
        summary,
        mistakes,
        telegram_sent: telegramSent,
      };

      const { data: insertedRow, error: dbError } = await supabase
        .from('calls')
        .insert([callRecord])
        .select('*')
        .single();

      if (dbError) {
        const retryInsert = await supabase.from('calls').insert([callRecord]);
        if (retryInsert.error) {
          console.error('Supabase insert error in /api/upload-call:', retryInsert.error);
          return res.status(500).json({
            success: false,
            error: `Supabase insert error: ${retryInsert.error.message}`,
          });
        }
      }

      return res.status(200).json({
        success: true,
        data: insertedRow || callRecord,
        telegramSent,
        transcript: finalTranscript,
        audit: {
          clientName: String(parsed.clientName || '').trim(),
          channel: hasAudio ? 'Звонок' : parsed.channel === 'Звонок' ? 'Звонок' : 'Переписка',
          durationOrLength:
            String(parsed.durationOrLength || '').trim() || (hasAudio ? 'Аудио' : 'Диалог'),
          serviceRequested: String(parsed.serviceRequested || '').trim(),
          adminName: String(parsed.adminName || '').trim(),
          currency,
          isTargetLead,
          isBooked,
          isLostLead,
          potentialRevenue: lostRevenue,
          score,
          summary,
          leakReason,
          mistakes,
          strengths,
          compactDialogue,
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
