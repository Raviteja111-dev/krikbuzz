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
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
    );
    expect(url).not.toContain('key=');
    expect(options.method).toBe('POST');
    expect(options.headers['x-goog-api-key']).toBe('gemini-secret');
    const body = JSON.parse(options.body);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.maxOutputTokens).toBeGreaterThan(0);
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
    const prompt = body.contents[0].parts[0].text;
    expect(prompt).toContain('[7,8]');
    expect(prompt).toContain('Rohan Mehta');
    expect(prompt).toContain('wicket');
  });

  it('uses thinkingLevel for Gemini 3 models instead of invalid thinkingBudget', async () => {
    const fetchImpl = vi.fn(async () =>
      geminiResponse('{"7":"Rohan drills it through the covers for four!"}'),
    );
    const service = createGeminiCommentaryService({
      apiKey: 'gemini-secret',
      model: 'gemini-3.5-flash-lite',
      fetchImpl,
    });

    await service.generateOverCommentary([deliveries[0]], {
      matchId: 'demo',
      innings: 1,
      over: 2,
    });

    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toContain('/models/gemini-3.5-flash-lite:generateContent');
    expect(options.headers['x-goog-api-key']).toBe('gemini-secret');
    const body = JSON.parse(options.body);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingLevel: 'minimal' });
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

  it('rejects commentary that contradicts or invents delivery facts', () => {
    expect(() =>
      validateOverCommentary(deliveries, {
        7: 'Rohan Mehta smashes it for six!',
        8: 'Bowled him! Sanjay knocks over Rohan.',
      }),
    ).toThrow(/invents a six/);
    expect(() =>
      validateOverCommentary(deliveries, {
        7: 'Rohan Mehta is out!',
        8: 'Bowled him! Sanjay knocks over Rohan.',
      }),
    ).toThrow(/claims a dismissal/);
    expect(() =>
      validateOverCommentary(deliveries, {
        7: 'Rohan drills it through the covers for four!',
        8: 'Bowled him! Rohan made 99 today.',
      }),
    ).toThrow(/ungrounded number/);
    expect(() =>
      validateOverCommentary(deliveries, {
        7: 'Rohan Mehta drills it through the covers for four!',
        8: 'Bowled him! Sanjay knocks over Rohan.',
      }),
    ).not.toThrow();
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

describe('Commentary dismissal and squad validation', () => {
  const nairDelivery = {
    seq: 21,
    over_number: 4,
    ball_number: 3,
    batter: 'Nair',
    bowler: 'Farhan Ali',
    batter_runs: 1,
    extra_runs: 0,
    extra_type: null,
    total_runs: 1,
    is_wicket: false,
    wicket_type: null,
  };
  const squad = {
    team1_squad: [
      { name: 'Nair', role: 'batter' },
      { name: 'Rahul', role: 'batter' },
      { name: 'Arjun', role: 'batter' },
      { name: 'Vivek', role: 'bowler' },
    ],
    team2_squad: [{ name: 'Farhan Ali', role: 'bowler' }],
  };

  const accepts = (text, delivery = nairDelivery, options = {}) => {
    expect(() => validateOverCommentary([delivery], { [delivery.seq]: text }, options)).not.toThrow();
  };
  const rejects = (text, delivery = nairDelivery, options = {}) => {
    expect(() => validateOverCommentary([delivery], { [delivery.seq]: text }, options)).toThrow(
      CommentaryGenerationError,
    );
  };

  it('accepts ordinary cricket commentary on non-wicket deliveries', () => {
    accepts('Farhan Ali bowled a full one and Nair takes a single.');
    accepts('Nair nudges it through mid-wicket for a single.');
    accepts('Nair pushes it out to deep cover for one.');
    accepts('The bowler bowled a full delivery.');
    accepts('The ball is bowled outside off.');
    accepts('The batter moves out of the crease.');
    accepts('Farhan Ali bowled a slower ball.');
    accepts('Nair moves out of the crease.');
    accepts('Nair drives through mid-wicket.');
    accepts('The wicketkeeper moves behind the stumps.');
  });

  it('rejects clear dismissal claims on non-wicket deliveries', () => {
    rejects('Nair is out!');
    rejects('OUT!');
    rejects('The batter is out.');
    rejects('Clean bowled!');
    rejects('Nair is clean bowled.');
    rejects('Caught by Farhan Ali.');
    rejects('The batter has been caught.');
    rejects('He takes the wicket.');
    rejects('Nair takes the wicket.');
    rejects('Nair is run out.');
    rejects('Nair is stumped.');
    rejects('Nair is trapped lbw.');
  });

  it('accepts recorded wicket commentary and rejects contradictory claims', () => {
    const wicketDelivery = {
      ...nairDelivery,
      batter_runs: 0,
      total_runs: 0,
      is_wicket: true,
      wicket_type: 'bowled',
    };
    accepts('Bowled him! Farhan Ali knocks over Nair.', wicketDelivery);
    accepts('Nair is clean bowled by Farhan Ali.', wicketDelivery);
    rejects('Not out.', wicketDelivery);
    rejects('No wicket.', wicketDelivery);
    rejects('The batter survives.', wicketDelivery);
    rejects('No dismissal occurred.', wicketDelivery);
  });

  it('allows delivery participants and rejects other known squad players', () => {
    accepts('Nair pushes it through cover.', nairDelivery, { squad });
    accepts('Farhan Ali bowls a full delivery.', nairDelivery, { squad });
    accepts('Nair takes a single.', nairDelivery, { squad });
    rejects('Rahul takes a single.', nairDelivery, { squad });
    rejects('Arjun drives it through cover.', nairDelivery, { squad });
    rejects('Vivek hits a boundary.', nairDelivery, { squad });
  });

  it('avoids guessing unknown names, partial-name false positives and ordinary words', () => {
    accepts('Unknown Player takes a single.', nairDelivery, { squad });
    accepts('Nair pushes it out to deep cover for one.', nairDelivery, { squad });
    accepts('Nair pushes it toward Rahuln for a single.', nairDelivery, { squad });
    accepts('Nair will push it through cover for a single.', nairDelivery, {
      squad: {
        team1_squad: ['Nair', 'Rahul', 'Will'],
        team2_squad: ['Farhan Ali', 'Cover'],
      },
    });
  });

  it('continues validating against participants when squad context is unavailable', () => {
    accepts('Nair takes a single.', nairDelivery, { squad: null });
    rejects('Nair is out!', nairDelivery, { squad: null });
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
    expect(url).toContain('/models/gemini-3.5-flash-lite:generateContent');
    expect(url).not.toContain('key=');
    expect(options.headers['x-goog-api-key']).toBe('key');
    const body = JSON.parse(options.body);
    expect(body.generationConfig.maxOutputTokens).toBe(256);
    const prompt = body.contents[0].parts[0].text;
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
