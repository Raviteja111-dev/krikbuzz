const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

function extractNumbers(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? {});
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

function extractText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const text = parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
  return text || null;
}

export function isGroundedAnswer(answer, facts) {
  if (typeof answer !== 'string') return false;
  const trimmed = answer.trim();
  if (trimmed.length === 0 || trimmed.length > 320) return false;
  const allowed = new Set(extractNumbers(facts));
  for (const number of extractNumbers(trimmed)) {
    if (!allowed.has(number)) return false;
  }
  return true;
}

export function createGeminiAskService({
  apiKey,
  model = 'gemini-2.5-flash',
  enabled = true,
  baseUrl = DEFAULT_BASE_URL,
  fetchImpl,
  timeoutMs = 8000,
} = {}) {
  async function phraseAnswer(question, facts, { fallbackAnswer } = {}) {
    const fallback = typeof fallbackAnswer === 'string' ? fallbackAnswer : '';
    if (!enabled || !apiKey) return fallback;
    const fetchFn = fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') return fallback;

    const prompt = [
      'You phrase verified cricket match answers for fans.',
      'Rewrite the verified answer as one short, friendly sentence.',
      'Do not add, remove or change any names, numbers or statistics. Use only the supplied facts.',
      `Verified facts (JSON): ${JSON.stringify(facts ?? {})}`,
      `Verified answer: ${fallback}`,
    ].join('\n');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchFn(
        `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
        {
          method: 'POST',
          signal: controller.signal,
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.2,
              maxOutputTokens: 80,
            },
          }),
        },
      );
    } catch {
      return fallback;
    } finally {
      clearTimeout(timeout);
    }

    if (!response?.ok) return fallback;
    let data;
    try {
      data = await response.json();
    } catch {
      return fallback;
    }
    const text = extractText(data);
    if (!text) return fallback;
    return isGroundedAnswer(text, facts) ? text : fallback;
  }

  return { phraseAnswer };
}
