export interface SafeJsonResult<T = Record<string, unknown>> {
  ok: boolean;
  status: number;
  data: T;
  rawText: string;
}

function stripHtmlTags(input: string): string {
  return input
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function safeFetchJson<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeJsonResult<T>> {
  const response = await fetch(input, init);
  const rawText = await response.text();
  const trimmed = rawText.trim();

  if (!trimmed) {
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: Сервер вернул пустой ответ.`);
    }
    return {
      ok: response.ok,
      status: response.status,
      data: {} as T,
      rawText,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const cleanSnippet = stripHtmlTags(trimmed).slice(0, 220);
    throw new Error(
      `HTTP ${response.status}: Сервер вернул некорректный ответ (не JSON)${
        cleanSnippet ? ` — ${cleanSnippet}` : '.'
      }`
    );
  }

  const obj = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  if (!response.ok) {
    const serverMessage =
      (typeof obj.error === 'string' && obj.error) ||
      (typeof obj.message === 'string' && obj.message) ||
      `HTTP ${response.status}: Ошибка запроса к серверу.`;
    throw new Error(serverMessage);
  }

  return {
    ok: response.ok,
    status: response.status,
    data: parsed as T,
    rawText,
  };
}
