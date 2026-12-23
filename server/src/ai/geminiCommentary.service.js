export class CommentaryGenerationError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'CommentaryGenerationError';
    if (options.cause) this.cause = options.cause;
  }
}

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

function extractResponseText(data) {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const text = parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('')
    .trim();
  return text || null;
}

function parseJsonObject(text) {
  const withoutFences = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    const parsed = JSON.parse(withoutFences);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed;
  } catch (error) {
    throw new CommentaryGenerationError('Commentary response was not valid JSON', {
      cause: error,
    });
  }
}

export function validateOverCommentary(deliveries, mapping) {
  if (!mapping || typeof mapping !== 'object' || Array.isArray(mapping)) {
    throw new CommentaryGenerationError('Commentary response must be a JSON object');
  }
  const requestedSeqs = new Set(deliveries.map((delivery) => Number(delivery.seq)));
  const keys = Object.keys(mapping);
  if (keys.length !== requestedSeqs.size) {
    throw new CommentaryGenerationError('Commentary response must cover each requested seq once');
  }
  const validated = {};
  for (const key of keys) {
    const seq = Number(key);
    if (!Number.isInteger(seq) || !requestedSeqs.has(seq)) {
      throw new CommentaryGenerationError(`Commentary response contains unknown seq ${key}`);
    }
    const text = mapping[key];
    if (typeof text !== 'string') {
      throw new CommentaryGenerationError(`Commentary for seq ${key} must be text`);
    }
    const trimmed = text.trim();
    if (trimmed.length === 0 || trimmed.length > 400) {
      throw new CommentaryGenerationError(`Commentary for seq ${key} is empty or too long`);
    }
    validated[seq] = trimmed;
  }
  return validated;
}

export function createGeminiCommentaryService({
  apiKey,
  model = 'gemini-2.5-flash',
  enabled = true,
  baseUrl = DEFAULT_BASE_URL,
  fetchImpl,
  timeoutMs = 8000,
} = {}) {
  async function generateOverCommentary(deliveries, { matchId, innings, over } = {}) {
    if (!enabled || !apiKey) {
      throw new CommentaryGenerationError('Gemini commentary is not configured');
    }
    const fetchFn = fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      throw new CommentaryGenerationError('Gemini commentary is not configured');
    }
    if (!Array.isArray(deliveries) || deliveries.length === 0) return {};

    const deliveryData = deliveries.map((delivery) => ({
      seq: delivery.seq,
      over: delivery.over_number,
      ball: delivery.ball_number,
      batter: delivery.batter,
      bowler: delivery.bowler,
      batter_runs: delivery.batter_runs,
      extras: delivery.extra_runs,
      extra_type: delivery.extra_type,
      total_runs: delivery.total_runs,
      wicket: delivery.is_wicket,
      wicket_type: delivery.wicket_type,
    }));
    const seqList = deliveryData.map((delivery) => delivery.seq);
    const prompt = [
      `Rewrite live cricket commentary for match ${matchId ?? 'demo'}, innings ${innings ?? '?'}, over ${over ?? '?'}.`,
      'Return ONLY a JSON object whose keys are the exact seq values below and whose values are one vivid, accurate sentence per delivery.',
      'Use only the supplied delivery data. Do not invent names, events or statistics.',
      `The object must contain exactly these keys: ${JSON.stringify(seqList)}.`,
      `Deliveries: ${JSON.stringify(deliveryData)}`,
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
              temperature: 0.3,
              responseMimeType: 'application/json',
            },
          }),
        },
      );
    } catch (error) {
      throw new CommentaryGenerationError('Gemini commentary request failed', { cause: error });
    } finally {
      clearTimeout(timeout);
    }

    if (!response?.ok) {
      throw new CommentaryGenerationError('Gemini commentary provider is unavailable');
    }
    let data;
    try {
      data = await response.json();
    } catch (error) {
      throw new CommentaryGenerationError('Gemini commentary returned invalid JSON', {
        cause: error,
      });
    }
    const text = extractResponseText(data);
    if (!text) {
      throw new CommentaryGenerationError('Gemini commentary response was empty');
    }
    const mapping = parseJsonObject(text);
    return validateOverCommentary(deliveries, mapping);
  }

  return { generateOverCommentary };
}
