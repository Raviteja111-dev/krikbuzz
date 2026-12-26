import {
  DEFAULT_GEMINI_BASE_URL,
  buildGeminiGenerationConfig,
  extractGeminiText,
  geminiGenerateContentUrl,
  geminiHeaders,
} from './geminiShared.js';

function extractNumbers(value) {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? {});
  return (text.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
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
  model = 'gemini-3.5-flash-lite',
  enabled = true,
  baseUrl = DEFAULT_GEMINI_BASE_URL,
  fetchImpl,
  timeoutMs = 8000,
  logger = null,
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
      response = await fetchFn(geminiGenerateContentUrl(baseUrl, model), {
        method: 'POST',
        signal: controller.signal,
        headers: geminiHeaders(apiKey),
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: buildGeminiGenerationConfig({
            model,
            temperature: 0.2,
            maxOutputTokens: 256,
          }),
        }),
      });
    } catch (error) {
      logger?.warn?.('Gemini ask request failed', {
        model,
        message: error?.message,
      });
      return fallback;
    } finally {
      clearTimeout(timeout);
    }

    if (!response?.ok) {
      logger?.warn?.('Gemini ask provider returned an error', {
        model,
        status: response?.status,
      });
      return fallback;
    }
    let data;
    try {
      data = await response.json();
    } catch {
      return fallback;
    }
    const text = extractGeminiText(data);
    if (!text) return fallback;
    return isGroundedAnswer(text, facts) ? text : fallback;
  }

  return { phraseAnswer };
}
