export class ModerationUnavailableError extends Error {
  constructor(message = 'Chat moderation is temporarily unavailable', options = {}) {
    super(message);
    this.name = 'ModerationUnavailableError';
    this.status = 503;
    this.expose = true;
    if (options.cause) this.cause = options.cause;
  }
}

const DEFAULT_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';

function parseModerationOutput(content) {
  if (typeof content !== 'string') {
    throw new ModerationUnavailableError('Moderation provider returned an invalid response');
  }
  const normalized = content.trim();
  if (/^safe\b/i.test(normalized) && !/unsafe/i.test(normalized)) {
    return { allowed: true };
  }
  if (/^unsafe\b/i.test(normalized)) {
    return { allowed: false };
  }
  throw new ModerationUnavailableError('Moderation provider returned an invalid response');
}

export function createGroqModerationService({
  apiKey,
  model = 'openai/gpt-oss-20b',
  enabled = true,
  endpoint = DEFAULT_ENDPOINT,
  fetchImpl,
  timeoutMs = 5000,
  logger = null,
} = {}) {
  async function moderateChatText(text) {
    if (!enabled || !apiKey) {
      throw new ModerationUnavailableError('Chat moderation is not configured');
    }
    const fetchFn = fetchImpl ?? globalThis.fetch;
    if (typeof fetchFn !== 'function') {
      throw new ModerationUnavailableError('Chat moderation is not configured');
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetchFn(endpoint, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          max_tokens: 200,
          ...(/gpt-oss/i.test(String(model)) ? { reasoning_effort: 'low' } : {}),
          messages: [
            {
              role: 'system',
              content:
                'You are a strict chat moderation classifier for a live cricket fan chat. Reply with exactly one word: safe or unsafe. Mark unsafe for abuse, harassment, hate, sexual content, threats, spam, scams, personal data, or unrelated advertising.',
            },
            {
              role: 'user',
              content: `Moderate this fan chat message:\n\n${text}`,
            },
          ],
        }),
      });
    } catch (error) {
      logger?.warn?.('Groq moderation request failed', {
        model,
        message: error?.message,
      });
      throw new ModerationUnavailableError('Chat moderation provider is unavailable', {
        cause: error,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!response?.ok) {
      logger?.warn?.('Groq moderation provider returned an error', {
        model,
        status: response?.status,
      });
      throw new ModerationUnavailableError('Chat moderation provider is unavailable');
    }

    let data;
    try {
      data = await response.json();
    } catch (error) {
      logger?.warn?.('Groq moderation returned invalid JSON', {
        model,
        message: error?.message,
      });
      throw new ModerationUnavailableError('Moderation provider returned an invalid response', {
        cause: error,
      });
    }

    const content = data?.choices?.[0]?.message?.content;
    try {
      return parseModerationOutput(content);
    } catch (error) {
      logger?.warn?.('Groq moderation returned an invalid classification', {
        model,
        message: error?.message,
      });
      throw error;
    }
  }

  return { moderateChatText };
}
