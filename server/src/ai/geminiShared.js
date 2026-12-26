export const DEFAULT_GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

export function geminiGenerateContentUrl(baseUrl, model) {
  return `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
}

export function geminiHeaders(apiKey) {
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'x-goog-api-key': apiKey,
  };
}

function supportsThinkingBudget(model) {
  return /gemini-2\.5(?:[.-]|$)/i.test(String(model ?? ''));
}

function supportsThinkingLevel(model) {
  return /gemini-3(?:[.-]|$)/i.test(String(model ?? ''));
}

export function buildGeminiGenerationConfig({
  model,
  temperature,
  maxOutputTokens,
  responseMimeType,
} = {}) {
  const config = {};
  if (typeof temperature === 'number') config.temperature = temperature;
  if (Number.isInteger(maxOutputTokens) && maxOutputTokens > 0) {
    config.maxOutputTokens = maxOutputTokens;
  }
  if (responseMimeType) config.responseMimeType = responseMimeType;
  if (supportsThinkingBudget(model)) {
    config.thinkingConfig = { thinkingBudget: 0 };
  } else if (supportsThinkingLevel(model)) {
    config.thinkingConfig = { thinkingLevel: 'minimal' };
  }
  return config;
}

export function extractGeminiText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const text = parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
  return text || null;
}
