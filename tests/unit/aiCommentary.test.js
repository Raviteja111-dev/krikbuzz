import { describe, expect, it, vi } from 'vitest';
import {
  createGeminiCommentaryService,
  validateOverCommentary,
  CommentaryGenerationError,
} from '../../server/src/ai/geminiCommentary.service.js';
import {
  createGeminiAskService,
  isGroundedAnswer,
} from '../../server/src/ai/geminiAsk.service.js';

const deliveries = [
  {
    seq: 7,
    over_number: 2,
    ball_number: 1,
    batter: 'Rohan Mehta',
    bowler: 'Sanjay Iyer',
    batter_runs: 4,
    extra_runs: 0,
    extra_type: null,
    total_runs: 4,
    is_wicket: false,
    wicket_type: null,
  },
  {
    seq: 8,
    over_number: 2,
    ball_number: 2,
    batter: 'Rohan Mehta',
    bowler: 'Sanjay Iyer',
    batter_runs: 0,
    extra_runs: 0,
    extra_type: null,
    total_runs: 0,
    is_wicket: true,
    wicket_type: 'bowled',
  },
];

function geminiResponse(text) {
  return {
    ok: true,
    status: 200,
    json: async () => ({
      candidates: [{ content: { parts: [{ text }] } }],
    }),
  };
}

describe('Gemini over commentary service', () => {
  it('sends exact delivery data and validates a seq-keyed commentary map', async () => {
    const fetchImpl = vi.fn(async () =>
      geminiResponse(
        '```json\n{"7":"Rohan drills it through the covers for four!","8":"Bowled him! Sanjay knocks over Rohan."}\n```',
      ),
    );
    const service = createGeminiCommentaryService({
      apiKey: 'gemini-secret',
      model: 'gemini-2.5-flash',
      fetchImpl,
    });

    const mapping = await service.generateOverCommentary(deliveries, {
      matchId: 'demo',
      innings: 1,
      over: 2,
    });

    expect(mapping).toEqual({
      7: 'Rohan drills it through the covers for four!',
      8: 'Bowled him! Sanjay knocks over Rohan.',
    });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=gemini-secret',
    );
    expect(options.method).toBe('POST');
    const body = JSON.parse(options.body);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    const prompt = body.contents[0].parts[0].text;
    expect(prompt).toContain('[7,8]');
    expect(prompt).toContain('Rohan Mehta');
    expect(prompt).toContain('wicket');
  });

  it('rejects malformed, incomplete, unknown-seq, duplicate-size and empty mappings', () => {
    expect(() => validateOverCommentary(deliveries, null)).toThrow(CommentaryGenerationError);
    expect(() => validateOverCommentary(deliveries, { 7: 'Only one' })).toThrow(
      CommentaryGenerationError,
    );
    expect(() =>
      validateOverCommentary(deliveries, { 7: 'ok', 8: 'ok', 9: 'unknown' }),
    ).toThrow(CommentaryGenerationError);
    expect(() => validateOverCommentary(deliveries, { 7: 'ok', 8: '   ' })).toThrow(
      CommentaryGenerationError,
    );
    expect(() => validateOverCommentary(deliveries, { 7: 'ok', 8: 'x'.repeat(401) })).toThrow(
      CommentaryGenerationError,
    );
    expect(() => validateOverCommentary(deliveries, { 7: 'ok', 8: null })).toThrow(
      CommentaryGenerationError,
    );
  });

  it('throws CommentaryGenerationError on missing config, HTTP errors, invalid JSON, empty and timeout', async () => {
    const base = { apiKey: 'key', fetchImpl: async () => geminiResponse('{"7":"a","8":"b"}') };
    await expect(createGeminiCommentaryService({}).generateOverCommentary(deliveries)).rejects.toBeInstanceOf(
      CommentaryGenerationError,
    );
    await expect(
      createGeminiCommentaryService({ ...base, enabled: false }).generateOverCommentary(deliveries),
    ).rejects.toBeInstanceOf(CommentaryGenerationError);
    await expect(
      createGeminiCommentaryService({
        ...base,
        fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}) }),
      }).generateOverCommentary(deliveries),
    ).rejects.toBeInstanceOf(CommentaryGenerationError);
    await expect(
      createGeminiCommentaryService({
        ...base,
        fetchImpl: async () => geminiResponse('not json'),
      }).generateOverCommentary(deliveries),
    ).rejects.toBeInstanceOf(CommentaryGenerationError);
    await expect(
      createGeminiCommentaryService({
        ...base,
        fetchImpl: async () => geminiResponse('["7","8"]'),
      }).generateOverCommentary(deliveries),
    ).rejects.toBeInstanceOf(CommentaryGenerationError);
    await expect(
      createGeminiCommentaryService({
        ...base,
        fetchImpl: async () => geminiResponse(''),
      }).generateOverCommentary(deliveries),
    ).rejects.toBeInstanceOf(CommentaryGenerationError);
    await expect(
      createGeminiCommentaryService({
        ...base,
        timeoutMs: 10,
        fetchImpl: (url, options) =>
          new Promise((resolve, reject) => {
            options.signal.addEventListener('abort', () => reject(new Error('aborted')));
          }),
      }).generateOverCommentary(deliveries),
    ).rejects.toBeInstanceOf(CommentaryGenerationError);
  });
});

describe('Gemini Ask phrasing service', () => {
  const facts = {
    intent: 'top_scorer',
    player: 'Rohan Mehta',
    runs: 14,
    run_rate: 13.71,
  };
  const fallbackAnswer = 'Rohan Mehta is currently the top scorer with 14 runs.';

  it('checks numeric grounding and accepts only numbers present in facts', () => {
    expect(isGroundedAnswer('Rohan Mehta leads with 14 runs.', facts)).toBe(true);
    expect(isGroundedAnswer('Rohan Mehta has 99 runs.', facts)).toBe(false);
    expect(isGroundedAnswer('', facts)).toBe(false);
    expect(isGroundedAnswer('x'.repeat(321), facts)).toBe(false);
    expect(isGroundedAnswer('His strike rate is 200.', facts)).toBe(false);
    expect(isGroundedAnswer('Rohan Mehta is scoring at 13.71.', facts)).toBe(true);
  });

  it('uses Gemini phrasing when grounded and returns the deterministic fallback otherwise', async () => {
    const fetchImpl = vi.fn(async () =>
      geminiResponse('Rohan Mehta leads the scoring with 14 runs.'),
    );
    const service = createGeminiAskService({ apiKey: 'key', fetchImpl });

    await expect(
      service.phraseAnswer('Who is the top scorer?', facts, { fallbackAnswer }),
    ).resolves.toBe('Rohan Mehta leads the scoring with 14 runs.');
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toContain('/models/gemini-2.5-flash:generateContent?key=key');
    const prompt = JSON.parse(options.body).contents[0].parts[0].text;
    expect(prompt).toContain('"runs":14');
    expect(prompt).toContain(fallbackAnswer);
  });

  it('falls back safely on missing keys, ungrounded numbers and provider failures', async () => {
    const ungrounded = createGeminiAskService({
      apiKey: 'key',
      fetchImpl: async () => geminiResponse('Rohan Mehta has 99 runs.'),
    });
    await expect(
      ungrounded.phraseAnswer('Who is the top scorer?', facts, { fallbackAnswer }),
    ).resolves.toBe(fallbackAnswer);

    const noKey = createGeminiAskService({ fetchImpl: async () => geminiResponse('Rohan 14.') });
    await expect(
      noKey.phraseAnswer('Who is the top scorer?', facts, { fallbackAnswer }),
    ).resolves.toBe(fallbackAnswer);

    const networkError = createGeminiAskService({
      apiKey: 'key',
      fetchImpl: async () => {
        throw new Error('network down');
      },
    });
    await expect(
      networkError.phraseAnswer('Who is the top scorer?', facts, { fallbackAnswer }),
    ).resolves.toBe(fallbackAnswer);

    const rateLimited = createGeminiAskService({
      apiKey: 'key',
      fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}) }),
    });
    await expect(
      rateLimited.phraseAnswer('Who is the top scorer?', facts, { fallbackAnswer }),
    ).resolves.toBe(fallbackAnswer);

    const empty = createGeminiAskService({
      apiKey: 'key',
      fetchImpl: async () => geminiResponse(''),
    });
    await expect(
      empty.phraseAnswer('Who is the top scorer?', facts, { fallbackAnswer }),
    ).resolves.toBe(fallbackAnswer);
  });
});
