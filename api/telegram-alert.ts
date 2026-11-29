import type { IncomingMessage, ServerResponse } from 'http';
import { GoogleGenAI } from '@google/genai';

type VercelLikeRequest = IncomingMessage & { body?: unknown };
type VercelLikeResponse = ServerResponse & {
  status?: (code: number) => VercelLikeResponse;
  json?: (body: unknown) => void;
};

type CurrencyCode = 'AMD' | 'RUB' | 'USD' | 'EUR';
type OutputLang = 'ru' | 'en' | 'hy';

const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  AMD: '֏',
  RUB: '₽',
  USD: '$',
  EUR: '€',
};

function resolveCurrency(raw: unknown): CurrencyCode {
  const val = String(raw || '').toUpperCase();
  if (val === 'AMD' || val === 'RUB' || val === 'USD' || val === 'EUR') return val;
  return 'RUB';
}

function resolveOutputLanguage(rawReportLang: unknown, rawLang: unknown): OutputLang {
  const r = String(rawReportLang || '').toLowerCase();
  if (r === 'en' || r === 'hy' || r === 'ru') return r;
  const l = String(rawLang || '').toLowerCase();
  if (l === 'en' || l === 'hy' || l === 'ru') return l;
  return 'ru';
}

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

async function readJsonBody(req: VercelLikeRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8'));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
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
    sendJson(res, 405, { error: `Method ${req.method || 'UNKNOWN'} not allowed.` });
    return;
  }

  try {
    if (!process.env.GEMINI_API_KEY) {
      sendJson(res, 500, { error: 'GEMINI_API_KEY is missing on server.' });
      return;
    }

    const body = await readJsonBody(req);
    const record = body.record as Record<string, unknown> | undefined;
    if (!record || typeof record !== 'object') {
      sendJson(res, 400, { error: 'Inquiry record data is required.' });
      return;
    }

    const outputLanguage = resolveOutputLanguage(body.reportLanguage, body.language);
    const currency = resolveCurrency(record.currency);
    const currencySymbol = CURRENCY_SYMBOLS[currency];

    const langInstruction =
      outputLanguage === 'en'
        ? 'Write strictly in crisp business ENGLISH.'
        : outputLanguage === 'hy'
        ? 'Գրիր խիստ մաքուր և գործնական ՀԱՅԵՐԵՆՈՎ (հայկական տառերով):'
        : 'Пиши строго на грамотном деловом РУССКОМ языке.';

    const mistakesList = Array.isArray(record.mistakes) ? record.mistakes.join('; ') : '';

    const prompt = `${langInstruction}
Generate a concise, executive Telegram alert for a business owner from RevCall based on this inquiry audit. Preserve exact names, phone numbers, and amounts with currency ${currencySymbol} (${currency}).

Inquiry details:
- Time & channel: ${String(record.timestamp || '')} (${String(record.channel || '')}, ${String(record.durationOrLength || '')})
- Client & request: ${String(record.clientName || '')} — ${String(record.serviceRequested || '')}
- Admin: ${String(record.adminName || '')}
- Score: ${String(record.score || '')} / 10
- Lead status: ${record.isLostLead ? 'LOST LEAD' : 'BOOKED / IN PROGRESS'}
- Potential loss: ${String(record.potentialRevenue || 0)} ${currencySymbol} (${currency})
- Reason / outcome: ${String(record.leakReason || '')}
- Mistakes: ${mistakesList}

Format requirements (4 concise blocks, zero fluff):
1. Status headline (e.g. RevCall · Lost Lead)
2. Key facts: Client, Service, Admin, Score, Potential Loss (${currencySymbol})
3. Root cause (1-2 sentences)
4. Immediate recommendation for the owner (concrete next step right now).`;

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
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

    let response: Awaited<ReturnType<typeof ai.models.generateContent>> | null = null;
    let lastError: unknown;
    for (const model of MODEL_CANDIDATES) {
      try {
        response = await ai.models.generateContent({ model, contents: prompt });
        break;
      } catch (err) {
        lastError = err;
        const disposition = getRetryDisposition(err);
        if (!disposition) throw err;
        if (disposition === 'wait-retry') {
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
      }
    }

    if (!response) {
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
              response = await ai.models.generateContent({ model: name, contents: prompt });
              break;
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
    }

    if (!response) {
      throw lastError instanceof Error
        ? lastError
        : new Error('No available Gemini model succeeded.');
    }

    const telegramText = (response.text || '').trim();
    if (!telegramText) {
      sendJson(res, 500, { error: 'Gemini did not return alert text.' });
      return;
    }

    sendJson(res, 200, { telegramText });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Telegram alert error.';
    sendJson(res, 500, { error: message });
  }
}
