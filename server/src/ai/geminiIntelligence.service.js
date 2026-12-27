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

function looksLikeScore(value) {
  return /\b\d{1,3}\s*\/\s*\d{1,2}\b/.test(String(value ?? ''));
}

export function isGroundedIntelligenceAnswer(answer, verifiedContext, fallbackAnswer) {
  if (typeof answer !== 'string') return false;
  const trimmed = answer.trim();
  if (trimmed.length === 0 || trimmed.length > 700) return false;
  if (trimmed === fallbackAnswer) return true;

  const contextNumbers = new Set(extractNumbers(verifiedContext));
  const fallbackNumbers = extractNumbers(fallbackAnswer);
  for (const number of extractNumbers(trimmed)) {
    if (contextNumbers.has(number) || fallbackNumbers.includes(number)) continue;
    return false;
  }

  if (!looksLikeScore(verifiedContext) && looksLikeScore(trimmed)) return false;
  return true;
}

export function createGeminiIntelligenceService({
  apiKey,
  model = 'gemini-3.5-flash-lite',
  enabled = true,
  baseUrl = DEFAULT_GEMINI_BASE_URL,
  fetchImpl,
  timeoutMs = 8000,
  logger = null,
} = {}) {
  async function phrase({
    question,
    verifiedContext,
    fallbackAnswer,
    mode = 'data',
  } = {}) {
    const fallback = typeof fallbackAnswer === 'string' ? fallbackAnswer : '';
    if (!fallback) return { answer: '', used: false };
    if (!enabled || !apiKey) return { answer: fallback, used: false };
    const fetchFn = fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') return { answer: fallback, used: false };

    const rules =
      mode === 'general'
        ? [
            'You phrase verified general cricket answers for fans.',
            'Rewrite the verified answer as a short, friendly response.',
            'Do not add new statistics, scores, player records, match results or records that are not in the verified answer or context.',
            'Do not change any names or numbers that appear in the verified answer.',
          ]
        : [
            'You phrase verified cricket intelligence answers for fans.',
            'Rewrite the verified answer as a short, clear, friendly response.',
            'Use only the verified context JSON and the verified answer below.',
            'Do not add, remove or change any names, scores, numbers, records, match states or results.',
            'If the verified answer says data is unavailable, keep it honest and do not guess.',
          ];

    const prompt = [
      ...rules,
      `Fan question: ${String(question ?? '').slice(0, 500)}`,
      `Verified context (JSON): ${JSON.stringify(verifiedContext ?? {})}`,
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
            maxOutputTokens: 320,
          }),
        }),
      });
    } catch (error) {
      logger?.warn?.('Gemini intelligence request failed', {
        model,
        message: error?.message,
      });
      return { answer: fallback, used: false };
    } finally {
      clearTimeout(timeout);
    }

    if (!response?.ok) {
      logger?.warn?.('Gemini intelligence provider returned an error', {
        model,
        status: response?.status,
      });
      return { answer: fallback, used: false };
    }

    let data;
    try {
      data = await response.json();
    } catch {
      return { answer: fallback, used: false };
    }
    const text = extractGeminiText(data);
    if (!text) return { answer: fallback, used: false };
    if (!isGroundedIntelligenceAnswer(text, verifiedContext, fallback)) {
      return { answer: fallback, used: false };
    }
    return { answer: text.trim(), used: true };
  }

  return { phrase };
}
