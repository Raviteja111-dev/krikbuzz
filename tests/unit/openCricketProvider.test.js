import { describe, expect, it, vi } from 'vitest';
import {
  createOpenCricketProvider,
  normalizeOpenCricketMatch,
  normalizeOpenCricketScorecard,
  normalizeOpenCricketDeliveries,
} from '../../server/src/providers/openCricketProvider.js';

function response(payload, { status = 200, ok = status >= 200 && status < 300 } = {}) {
  return { status, ok, json: async () => payload };
}

const config = {
  OPENCRICKET_API_KEY: 'oc_live_test_key',
  OPENCRICKET_API_BASE_URL: 'https://opencricketapi.com/v1',
};

describe('OpenCricket provider', () => {
  it('uses Bearer auth and normalizes Starter-plan matches and scorecards', async () => {
    const fetchImpl = vi.fn(async () =>
      response({
        data: [
          {
            id: 'match_cs_1',
            event_name: 'India tour match',
            format: 'T20',
            date: '2026-12-23',
            result: 'India won',
            teams: [{ id: 'team_cs_india', name: 'India' }],
            innings: [{ number: 1, team: 'India', total: { runs: 180, wickets: 6, overs: '20', balls: 120 } }],
          },
        ],
        meta: { source: 'Cricsheet' },
      }),
    );
    const provider = createOpenCricketProvider({ config, fetchImpl });

    expect(provider.capabilities).toMatchObject({
      liveScores: false,
      ballByBall: false,
      scorecards: true,
    });
    const result = await provider.fetchCurrentMatches();
    expect(result.data).toHaveLength(1);
    expect(fetchImpl.mock.calls[0][1].headers).toMatchObject({
      Authorization: 'Bearer oc_live_test_key',
      Accept: 'application/json',
    });
    expect(fetchImpl.mock.calls[0][0]).toContain('/v1/matches');

    expect(normalizeOpenCricketMatch(result.data[0])).toMatchObject({
      provider: 'opencricket',
      provider_match_id: 'match_cs_1',
      status: 'completed',
      score: [{ runs: 180, wickets: 6, overs: '20', legal_balls: 120 }],
    });
  });

  it('maps invalid keys, 429, unavailable and timeout failures', async () => {
    const unauthorized = createOpenCricketProvider({
      config,
      fetchImpl: async () => response({ error: { code: 'invalid_api_key' } }, { status: 401, ok: false }),
    });
    await expect(unauthorized.fetchCurrentMatches()).rejects.toMatchObject({ code: 'UNAUTHORIZED' });

    const quota = createOpenCricketProvider({
      config,
      fetchImpl: async () => response({}, { status: 429, ok: false }),
    });
    await expect(quota.fetchCurrentMatches()).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' });

    const unavailable = createOpenCricketProvider({
      config,
      fetchImpl: async () => response({}, { status: 503, ok: false }),
    });
    await expect(unavailable.fetchCurrentMatches()).rejects.toMatchObject({ code: 'UNAVAILABLE' });

    const timeout = createOpenCricketProvider({
      config,
      timeoutMs: 15,
      fetchImpl: async (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            reject(error);
          });
        }),
    });
    await expect(timeout.fetchCurrentMatches()).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('normalizes scorecards and does not invent Developer-only delivery data', () => {
    expect(
      normalizeOpenCricketScorecard([
        {
          team: 'India',
          batting: [{ name: 'R Sharma', runs: 50, balls: 30, fours: 4, sixes: 2 }],
          bowling: [{ name: 'B Bowler', overs: '4', runs: 24, wickets: 2, economy: 6 }],
        },
      ]).innings[0].batting[0],
    ).toMatchObject({ name: 'R Sharma', runs: 50, balls: 30 });

    expect(normalizeOpenCricketDeliveries([])).toEqual([]);
  });

  it('maps the real OpenCricket list/scorecard payload shapes', () => {
    const match = normalizeOpenCricketMatch({
      id: 'match_cs_1566847',
      date: '2026-12-19',
      format: 'T20',
      venue: { name: 'Terdthai Cricket Ground' },
      teams: [
        { id: 'team_cs_singapore', name: 'Singapore' },
        { id: 'team_cs_thailand', name: 'Thailand' },
      ],
      innings: [
        { number: 1, team_id: 'team_cs_singapore', runs: 146, wickets: 8, overs: '20' },
        { number: 2, team_id: 'team_cs_thailand', runs: 149, wickets: 4, overs: '18.4' },
      ],
      result: 'Thailand won by 6 wickets',
    });

    expect(match).toMatchObject({
      provider: 'opencricket',
      provider_match_id: 'match_cs_1566847',
      name: 'Singapore vs Thailand',
      status: 'completed',
      venue: 'Terdthai Cricket Ground',
      score: [
        { team: 'Singapore', runs: 146, wickets: 8, overs: '20', legal_balls: 120 },
        { team: 'Thailand', runs: 149, wickets: 4, overs: '18.4', legal_balls: 112 },
      ],
    });

    const scorecard = normalizeOpenCricketScorecard([
      {
        team: 'Singapore',
        batting: [
          {
            name: 'A Kappala',
            runs: 16,
            balls: 15,
            fours: 3,
            sixes: 0,
            dismissal: { text: 'c P Thongsa b A Wichakam', kind: 'caught' },
          },
        ],
        bowling: [{ name: 'C Pengkumta', overs: '4', maidens: 0, runs: 28, wickets: 1, economy: 7 }],
      },
    ]);
    expect(scorecard.innings[0].batting[0]).toMatchObject({
      name: 'A Kappala',
      runs: 16,
      balls: 15,
      dismissal: 'c P Thongsa b A Wichakam',
    });
    expect(scorecard.innings[0].bowling[0]).toMatchObject({
      name: 'C Pengkumta',
      overs: '4',
      runs: 28,
      wickets: 1,
      economy: 7,
    });
  });

  it('rejects live and ball-by-ball calls on the Starter plan', async () => {
    const provider = createOpenCricketProvider({ config, fetchImpl: vi.fn() });
    await expect(provider.fetchLiveMatches()).rejects.toMatchObject({ code: 'FEATURE_UNAVAILABLE' });
    await expect(provider.fetchBallByBall('match_cs_1')).rejects.toMatchObject({
      code: 'FEATURE_UNAVAILABLE',
    });
  });
});
