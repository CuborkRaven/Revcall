import type { IncomingMessage, ServerResponse } from 'http';
import { GoogleGenAI, Type } from '@google/genai';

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
    const companyName = String(body.companyName || 'Компания').trim();
    const currency = resolveCurrency(body.currency);
    const currencySymbol = CURRENCY_SYMBOLS[currency];
    const outputLanguage = resolveOutputLanguage(body.reportLanguage, body.language);
    const records = Array.isArray(body.records) ? body.records : [];

    if (records.length === 0) {
      sendJson(res, 400, {
        error:
          outputLanguage === 'en'
            ? 'No audited inquiries available to generate a daily summary.'
            : outputLanguage === 'hy'
            ? 'Օրվա ամփոփման համար վերլուծված դիմումներ չկան։'
            : 'Нет проанализированных обращений за день для формирования сводки.',
      });
      return;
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

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

    const summaryPrompt = `Generate an end-of-day owner summary for "${companyName}".

Shift metrics:
- Total inquiries: ${totalCalls}
- Qualified leads: ${targetLeads}
- Lost clients: ${lostLeads}
- Total lost revenue: ${totalLostRevenue} ${currencySymbol} (${currency})
- Average admin score: ${averageScore} / 10

Inquiry digest:
${recordsDigest}`;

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
        response = await ai.models.generateContent({
          model,
          contents: summaryPrompt,
          config: {
            systemInstruction,
            responseMimeType: 'application/json',
            responseSchema: summarySchema,
          },
        });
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
              response = await ai.models.generateContent({
                model: name,
                contents: summaryPrompt,
                config: {
                  systemInstruction,
                  responseMimeType: 'application/json',
                  responseSchema: summarySchema,
                },
              });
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

    const parsed = JSON.parse((response.text || '{}').trim()) as {
      topMistakes?: unknown[];
      ownerVerdict?: string;
      actionPlan?: unknown[];
      telegramSummaryText?: string;
    };

    sendJson(res, 200, {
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
    const message = error instanceof Error ? error.message : 'Summary generation failed.';
    sendJson(res, 500, { error: message });
  }
}
