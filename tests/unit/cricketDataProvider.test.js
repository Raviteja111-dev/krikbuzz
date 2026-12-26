import { describe, expect, it, vi } from 'vitest';
import {
  createCricketDataProvider,
  CricketProviderError,
  mapProviderStatus,
  normalizeProviderMatch,
  normalizeScorecard,
  oversToLegalBalls,
} from '../../server/src/services/cricketDataProvider.js';

function response(payload, { status = 200, ok = status >= 200 && status < 300 } = {}) {
  return {
    status,
    ok,
    json: async () => payload,
  };
}

const baseConfig = {
  CRICKET_API_ENABLED: true,
  CRICKET_API_KEY: 'super-secret-key',
  CRICKET_API_BASE_URL: 'https://api.cricapi.com/v1',
};

describe('CricketData provider', () => {
  it('normalizes overs and match status safely', () => {
    expect(oversToLegalBalls('10.4')).toBe(64);
    expect(oversToLegalBalls('0.0')).toBe(0);
    expect(oversToLegalBalls('bad')).toBe(0);

    expect(mapProviderStatus({ status: 'Match not started', matchStarted: false })).toBe('upcoming');
    expect(mapProviderStatus({ status: 'Mumbai need 20 runs', matchStarted: true })).toBe('live');
    expect(mapProviderStatus({ status: 'Mumbai won by 5 wickets', matchEnded: true })).toBe('completed');
  });

  it('normalizes provider match and scorecard payloads', () => {
    const match = normalizeProviderMatch({
      id: 'abc-1',
      name: 'Mumbai vs Chennai',
      matchType: 't20',
      status: 'Live',
      matchStarted: true,
      teams: ['Mumbai', 'Chennai'],
      score: [{ team: 'Mumbai', inning: 'Mumbai Innings', r: 120, w: 3, o: '14.2' }],
    });
    expect(match).toMatchObject({
      provider_match_id: 'abc-1',
      status: 'live',
      team_info: [],
      score: [{ runs: 120, wickets: 3, overs: '14.2', legal_balls: 86 }],
    });

    const scorecard = normalizeScorecard({
      id: 'abc-1',
      scorecard: [
        {
          inning: 'Mumbai Innings',
          batting: [
            {
              batsman: { name: 'R Sharma' },
              'dismissal-text': 'caught by Dhoni',
              r: 50,
              b: 30,
              '4s': 4,
              '6s': 2,
            },
          ],
          bowling: [{ bowler: 'M Pathirana', o: '4', r: 24, w: 2 }],
        },
      ],
    });
    expect(scorecard.innings[0].batting[0]).toMatchObject({
      name: 'R Sharma',
      dismissal: 'caught by Dhoni',
      runs: 50,
      balls: 30,
      fours: 4,
      sixes: 2,
    });
    expect(scorecard.innings[0].bowling[0]).toMatchObject({
      name: 'M Pathirana',
      overs: '4',
      runs: 24,
      wickets: 2,
    });
  });

  it('fetches current matches using a backend-only API key', async () => {
    const fetchImpl = vi.fn(async () =>
      response({
        status: 'success',
        data: [{ id: 'abc-1', name: 'Mumbai vs Chennai', teams: [] }],
        info: { hitsToday: 1 },
      }),
    );
    const logger = { warn: vi.fn(), info: vi.fn(), error: vi.fn() };
    const provider = createCricketDataProvider({ config: baseConfig, fetchImpl, logger });

    const result = await provider.fetchCurrentMatches({ offset: 25 });

    expect(result.data).toHaveLength(1);
    expect(result.info).toEqual({ hitsToday: 1 });
    const [url, options] = fetchImpl.mock.calls[0];
    expect(url).toContain('/currentMatches?');
    expect(url).toContain('apikey=super-secret-key');
    expect(url).toContain('offset=25');
    expect(options.headers).toEqual({ Accept: 'application/json' });
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('super-secret-key');
  });

  it('does not make a request when disabled or missing a key', async () => {
    const fetchImpl = vi.fn();
    const disabled = createCricketDataProvider({
      config: { ...baseConfig, CRICKET_API_ENABLED: false },
      fetchImpl,
    });
    const missing = createCricketDataProvider({
      config: { ...baseConfig, CRICKET_API_KEY: '   ' },
      fetchImpl,
    });

    await expect(disabled.fetchCurrentMatches()).rejects.toMatchObject({ code: 'DISABLED' });
    await expect(missing.fetchCurrentMatches()).rejects.toMatchObject({ code: 'NOT_CONFIGURED' });
    expect(disabled.notReadyReason()).toBe('disabled');
    expect(missing.notReadyReason()).toBe('not_configured');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('maps quota, auth and invalid payload failures to sanitized codes', async () => {
    const providerWith = (fetchImpl, logger = { warn: vi.fn() }) =>
      createCricketDataProvider({ config: baseConfig, fetchImpl, logger });

    await expect(
      providerWith(async () => response({ status: 'error', reason: 'Hits today exceeded' })).fetchCurrentMatches(),
    ).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
    await expect(
      providerWith(async () => response({ status: 'error', reason: 'Invalid api key' })).fetchCurrentMatches(),
    ).rejects.toMatchObject({ code: 'UNAUTHORIZED' });
    await expect(
      providerWith(async () => response({ status: 'success', data: 'not-an-array' })).fetchCurrentMatches(),
    ).rejects.toMatchObject({ code: 'INVALID_RESPONSE' });
    await expect(
      providerWith(async () => response({}, { status: 429, ok: false })).fetchCurrentMatches(),
    ).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });
    await expect(
      providerWith(async () => response({}, { status: 503, ok: false })).fetchCurrentMatches(),
    ).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  });

  it('times out slow provider calls', async () => {
    const provider = createCricketDataProvider({
      config: baseConfig,
      timeoutMs: 15,
      fetchImpl: async (_url, { signal }) =>
        new Promise((resolve, reject) => {
          signal.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    });

    await expect(provider.fetchCurrentMatches()).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('keeps commentary unsupported as an explicit feature error', async () => {
    const provider = createCricketDataProvider({
      config: baseConfig,
      fetchImpl: async () =>
        response({ status: 'error', reason: 'Ball by ball is not available in your plan' }),
    });

    await expect(provider.fetchBallByBall('abc-1')).rejects.toBeInstanceOf(CricketProviderError);
    await expect(provider.fetchBallByBall('abc-1')).rejects.toMatchObject({
      code: 'FEATURE_UNAVAILABLE',
    });
  });

  it('treats a match without ball-by-ball data as unavailable rather than an outage', async () => {
    const provider = createCricketDataProvider({
      config: baseConfig,
      fetchImpl: async () =>
        response({ status: 'failure', reason: 'ERR: Not able to get BBB for match abc-1' }),
    });

    await expect(provider.fetchBallByBall('abc-1')).rejects.toMatchObject({
      code: 'FEATURE_UNAVAILABLE',
    });
  });
});
