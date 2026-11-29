import type { IncomingMessage, ServerResponse } from 'http';

type VercelLikeRequest = IncomingMessage & { body?: unknown };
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
    const body = await readJsonBody(req);
    const botToken = String(body.botToken || process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const chatId = String(body.chatId || process.env.TELEGRAM_CHAT_ID || '').trim();
    const text = String(body.text || '').trim();

    if (!botToken || !chatId) {
      sendJson(res, 400, {
        error: 'Укажите Telegram Bot Token и Chat ID владельца в разделе «Настройки».',
      });
      return;
    }
    if (!text) {
      sendJson(res, 400, {
        error: 'Текст сообщения для Telegram не может быть пустым.',
      });
      return;
    }

    const telegramUrl = `https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`;
    const tgResponse = await fetch(telegramUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
    });

    const tgText = await tgResponse.text();
    let tgData: { ok?: boolean; description?: string; result?: unknown } = {};
    try {
      tgData = JSON.parse(tgText) as typeof tgData;
    } catch {
      tgData = {};
    }

    if (!tgResponse.ok || !tgData.ok) {
      sendJson(res, tgResponse.status || 400, {
        error:
          tgData.description ||
          'Telegram API отклонил запрос. Проверьте Bot Token и Chat ID.',
      });
      return;
    }

    sendJson(res, 200, { ok: true, result: tgData.result });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Telegram network error.';
    sendJson(res, 500, { error: message });
  }
}
