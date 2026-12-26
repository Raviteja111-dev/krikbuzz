import { describe, expect, it, vi } from 'vitest';
import {
  createGroqModerationService,
  ModerationUnavailableError,
} from '../../server/src/ai/groqModeration.service.js';

function jsonResponse(body, { ok = true, status = 200 } = {}) {
  return {
    ok,
    status,
    json: async () => body,
  };
}

describe('Groq chat moderation service', () => {
  it('sends a strict classifier request to Groq and allows safe text', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: 'safe' } }] }),
    );
    const service = createGroqModerationService({
      apiKey: 'groq-secret',
      model: 'openai/gpt-oss-20b',
      fetchImpl,
    });

    const result = await service.moderateChatText('What a shot!');

    expect(result).toEqual({ allowed: true });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    expect(options.method).toBe('POST');
    expect(options.headers.Authorization).toBe('Bearer groq-secret');
    expect(options.headers['Content-Type']).toBe('application/json');
    const body = JSON.parse(options.body);
    expect(body.model).toBe('openai/gpt-oss-20b');
    expect(body.max_tokens).toBe(200);
    expect(body.temperature).toBe(0);
    expect(body.reasoning_effort).toBe('low');
    expect(body.messages[1].content).toContain('What a shot!');
  });

  it('returns allowed false when Groq flags unsafe content', async () => {
    const fetchImpl = vi.fn(async () =>
      jsonResponse({ choices: [{ message: { content: 'unsafe\nS2' } }] }),
    );
    const service = createGroqModerationService({ apiKey: 'key', fetchImpl });

    await expect(service.moderateChatText('abuse')).resolves.toEqual({ allowed: false });
  });

  it('fails closed with 503 when the API key is missing or moderation is disabled', async () => {
    const fetchImpl = vi.fn();
    const missingKey = createGroqModerationService({ fetchImpl });
    const disabled = createGroqModerationService({
      apiKey: 'key',
      enabled: false,
      fetchImpl,
    });

    await expect(missingKey.moderateChatText('hello')).rejects.toMatchObject({
      name: 'ModerationUnavailableError',
      status: 503,
    });
    await expect(disabled.moderateChatText('hello')).rejects.toBeInstanceOf(
      ModerationUnavailableError,
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('fails closed on provider errors, timeouts, malformed JSON and invalid output', async () => {
    const makeService = (fetchImpl, timeoutMs = 5000) =>
      createGroqModerationService({ apiKey: 'secret-key', fetchImpl, timeoutMs });

    const rateLimited = makeService(async () => jsonResponse({}, { ok: false, status: 429 }));
    await expect(rateLimited.moderateChatText('hi')).rejects.toMatchObject({ status: 503 });

    const networkError = makeService(async () => {
      throw new Error('socket hang up');
    });
    await expect(networkError.moderateChatText('hi')).rejects.toMatchObject({ status: 503 });

    const malformedJson = makeService(async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new SyntaxError('bad json');
      },
    }));
    await expect(malformedJson.moderateChatText('hi')).rejects.toMatchObject({ status: 503 });

    for (const content of ['', 'maybe', 'safe unsafe', 'S1', null]) {
      const invalidOutput = makeService(async () =>
        jsonResponse({ choices: [{ message: { content } }] }),
      );
      await expect(invalidOutput.moderateChatText('hi')).rejects.toMatchObject({ status: 503 });
    }

    const timeoutService = makeService(
      (url, options) =>
        new Promise((resolve, reject) => {
          options.signal.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }),
      10,
    );
    await expect(timeoutService.moderateChatText('hi')).rejects.toMatchObject({
      name: 'ModerationUnavailableError',
      status: 503,
    });
  });
});
