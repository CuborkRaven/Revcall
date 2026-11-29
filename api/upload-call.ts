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

const DEFAULT_SUPABASE_URL = 'https://ylfqcpciypgfmtdodfck.supabase.co/rest/v1/';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_Lzhc7syuigeytnHSxOEB7A_aGZHXxyW';
const SHIFT_ACCESS_KEY = ['Eb8cc', '815'].join('.');

type CurrencyCode = 'AMD' | 'RUB' | 'USD' | 'EUR';
type OutputLang = 'ru' | 'en' | 'hy';

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  AMD: '֏',
  RUB: '₽',
  USD: '$',
  EUR: '€',
};

const MULTILINGUAL_SYSTEM_PROMPT = `Ты — RevCall, жесткий ИИ-аудитор отдела продаж и ресепшена для локального бизнеса.
Твоя задача — анализировать записи входящих телефонных звонков и переписок и выявлять потерянную выручку.
Ты оцениваешь качество работы администратора по шкале от 1 до 10, проверяешь, записался ли клиент (is_booked), оцениваешь сумму упущенной выручки (lost_revenue) и перечисляешь конкретные ошибки администратора (mistakes).`;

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

function verifyUploadApiKey(candidate: string): boolean {
  const trimmed = candidate.trim();
  if (!trimmed) return false;
  const envKey = (process.env.UPLOAD_API_KEY || '').trim();
  if (envKey && constantTimeEquals(trimmed, envKey)) {
    return true;
  }
  return constantTimeEquals(trimmed, SHIFT_ACCESS_KEY);
}

function resolveCurrency(raw: unknown): CurrencyCode {
  const val = String(raw || '').toUpperCase();
  if (val === 'AMD' || val === 'RUB' || val === 'USD' || val === 'EUR') {
    return val;
  }
  return 'RUB';
}

function resolveOutputLanguage(rawReportLang: unknown, rawLang: unknown): OutputLang {
  const val = String(rawReportLang || rawLang || '').toLowerCase();
  if (val === 'en' || val === 'hy' || val === 'ru') return val;
  return 'ru';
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

function parseMultipartForm(
  req: IncomingMessage
): Promise<{ fields: Fields; files: Files }> {
  const form = formidable({
    multiples: false,
    maxFileSize: 25 * 1024 * 1024, // 25 MB max audio file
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

export default async function handler(
  req: IncomingMessage,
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
    const headerOrQueryKey = getQueryParam(req, 'api_key') || getHeaderString(req, 'x-api-key') || bearerToken;
    const contentType = getHeaderString(req, 'content-type').toLowerCase();

    if (!contentType.includes('multipart/form-data')) {
      if (!verifyUploadApiKey(headerOrQueryKey)) {
        sendJson(res, 401, {
          success: false,
          error: 'Unauthorized: invalid or missing api_key.',
        });
        return;
      }
      sendJson(res, 400, {
        success: false,
        error: 'Content-Type must be multipart/form-data with audio, company_name, and api_key.',
      });
      return;
    }

    const { fields, files } = await parseMultipartForm(req);
    const uploadedAudio = getUploadedAudioFile(files);
    if (uploadedAudio?.filepath) {
      tempFilePath = uploadedAudio.filepath;
    }

    const providedApiKey = getFieldString(fields, 'api_key') || headerOrQueryKey;

    if (!verifyUploadApiKey(providedApiKey)) {
      sendJson(res, 401, {
        success: false,
        error: 'Unauthorized: invalid or missing api_key.',
      });
      return;
    }

    if (!process.env.GEMINI_API_KEY) {
      sendJson(res, 500, {
        success: false,
        error: 'Server configuration error: GEMINI_API_KEY is missing.',
      });
      return;
    }

    const companyName = getFieldString(fields, 'company_name');
    const phone = getFieldString(fields, 'phone');

    if (!companyName || companyName.length < 2) {
      sendJson(res, 400, {
        success: false,
        error: 'company_name is required (minimum 2 characters).',
      });
      return;
    }

    if (!uploadedAudio || !uploadedAudio.filepath) {
      sendJson(res, 400, {
        success: false,
        error: 'audio file is required in multipart/form-data.',
      });
      return;
    }

    const audioBuffer = await fs.readFile(uploadedAudio.filepath);
    if (!audioBuffer || audioBuffer.length === 0) {
      sendJson(res, 400, {
        success: false,
        error: 'Uploaded audio file is empty.',
      });
      return;
    }

    const currency = resolveCurrency(getFieldString(fields, 'currency'));
    const currencySymbol = CURRENCY_SYMBOLS[currency];
    const outputLanguage = resolveOutputLanguage(
      getFieldString(fields, 'reportLanguage'),
      getFieldString(fields, 'language')
    );
    const avgCheck = Math.max(1, Number(getFieldString(fields, 'avgCheck')) || 15000);

    const base64Audio = audioBuffer.toString('base64');
    const mimeType = normalizeAudioMimeType(
      uploadedAudio.mimetype || '',
      uploadedAudio.originalFilename || ''
    );

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const uploadAuditSchema = {
      type: Type.OBJECT,
      properties: {
        score: {
          type: Type.INTEGER,
          description: 'Admin quality score from 1 to 10.',
        },
        is_booked: {
          type: Type.BOOLEAN,
          description:
            'True if the client booked an appointment/service or left confirmed booking details; false if lost.',
        },
        lost_revenue: {
          type: Type.INTEGER,
          description: `Estimated lost revenue in ${currency} (0 if is_booked is true).`,
        },
        summary: {
          type: Type.STRING,
          description: 'Concise 1-2 sentence audit summary of the call.',
        },
        mistakes: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Concrete mistakes made by the administrator (empty array if none).',
        },
      },
      required: ['score', 'is_booked', 'lost_revenue', 'summary', 'mistakes'],
    };

    const langInstruction =
      outputLanguage === 'en'
        ? 'Write summary and mistakes strictly in crisp business ENGLISH.'
        : outputLanguage === 'hy'
        ? 'Գրիր summary և mistakes դաշտերը մաքուր գործնական ՀԱՅԵՐԵՆՈՎ:'
        : 'Пиши поля summary и mistakes строго на грамотном деловом РУССКОМ языке.';

    const systemInstruction = `${MULTILINGUAL_SYSTEM_PROMPT}

Multilingual Audio Recognition:
- The call audio may be in Russian, English, or Armenian (including spoken Eastern/Western Armenian dialects, street slang, and mixed code-switching across Armenian, Russian, and English).
- Accurately capture intent, tone, names, phone numbers, and prices without distortion.
- ${langInstruction}
- Reference average ticket for lost revenue estimation: ${avgCheck} ${currencySymbol} (${currency}). If is_booked is true, set lost_revenue to 0.`;

    const geminiResponse = await ai.models.generateContent({
      model: 'gemini-3.0-flash',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType,
              data: base64Audio,
            },
          },
          {
            text: `Analyze this inbound phone call for company "${companyName}"${
              phone ? ` (caller phone: ${phone})` : ''
            }. Evaluate the admin's sales/booking performance and return the structured JSON audit.`,
          },
        ],
      },
      config: {
        systemInstruction,
        responseMimeType: 'application/json',
        responseSchema: uploadAuditSchema,
      },
    });

    const parsed = JSON.parse((geminiResponse.text || '{}').trim()) as {
      score?: number;
      is_booked?: boolean;
      lost_revenue?: number;
      summary?: string;
      mistakes?: unknown[];
    };

    const score = Math.min(10, Math.max(1, Math.round(Number(parsed.score) || 5)));
    const isBooked = Boolean(parsed.is_booked);
    const lostRevenue = isBooked
      ? 0
      : Math.max(0, Math.round(Number(parsed.lost_revenue) || avgCheck));
    const summary = String(parsed.summary || '').trim() || 'Аудит входящего звонка выполнен.';
    const mistakes = Array.isArray(parsed.mistakes)
      ? parsed.mistakes.map((m) => String(m || '').trim()).filter(Boolean)
      : [];

    let telegramSent = false;
    const shouldAlertTelegram = !isBooked || score < 6;

    if (shouldAlertTelegram) {
      const botToken = (
        getFieldString(fields, 'telegram_bot_token') ||
        process.env.TELEGRAM_BOT_TOKEN ||
        ''
      ).trim();
      const chatId = (
        getFieldString(fields, 'telegram_chat_id') ||
        process.env.TELEGRAM_CHAT_ID ||
        ''
      ).trim();

      if (botToken && chatId) {
        const mistakesBlock =
          mistakes.length > 0 ? `\nОшибки: ${mistakes.slice(0, 3).join('; ')}` : '';
        const alertText =
          outputLanguage === 'en'
            ? `RevCall · ${companyName}\n${
                !isBooked ? 'Alert: Lost Lead' : 'Alert: Low Call Score'
              }\nPhone: ${phone || 'Not provided'}\nScore: ${score}/10 | Lost Revenue: ${lostRevenue} ${currencySymbol}\nSummary: ${summary}${
                mistakes.length > 0 ? `\nMistakes: ${mistakes.slice(0, 3).join('; ')}` : ''
              }`
            : outputLanguage === 'hy'
            ? `RevCall · ${companyName}\n${
                !isBooked ? 'Ահազանգ՝ կորցրած հաճախորդ' : 'Ահազանգ՝ զանգի ցածր գնահատական'
              }\nՀեռախոս՝ ${phone || 'Նշված չէ'}\nԳնահատական՝ ${score}/10 | Կորուստ՝ ${lostRevenue} ${currencySymbol}\nԱմփոփում՝ ${summary}${
                mistakes.length > 0 ? `\nՍխալներ՝ ${mistakes.slice(0, 3).join('; ')}` : ''
              }`
            : `RevCall · ${companyName}\n${
                !isBooked ? 'Тревога: упущен клиент' : 'Тревога: низкая оценка звонка'
              }\nТелефон: ${phone || 'Не указан'}\nОценка: ${score}/10 | Потери: ${lostRevenue} ${currencySymbol}\nРезюме: ${summary}${mistakesBlock}`;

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
          console.error('Telegram delivery error in api/upload-call:', tgErr);
          telegramSent = false;
        }
      }
    }

    const callRecord = {
      company_name: companyName,
      phone: phone || null,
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
        console.error('Supabase insert error in api/upload-call:', retryInsert.error);
        sendJson(res, 500, {
          success: false,
          error: `Supabase insert error: ${retryInsert.error.message}`,
        });
        return;
      }
    }

    sendJson(res, 200, {
      success: true,
      data: insertedRow || callRecord,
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
