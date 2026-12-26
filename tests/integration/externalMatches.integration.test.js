import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { createExternalMatchesRepository } from '../../server/src/repositories/externalMatches.repository.js';
import { createCricketApiQuota } from '../../server/src/services/cricketApiQuota.js';
import { createExternalMatchesService } from '../../server/src/services/externalMatches.service.js';
import { CricketProviderError } from '../../server/src/services/cricketDataProvider.js';
import { MatchHub } from '../../server/src/websocket/hub.js';
import { createApp } from '../../server/src/app.js';
import { parseEnv } from '../../server/src/config/env.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };
const missingStaticDir = path.resolve('tests', '.missing-static-dir');
const testConfig = parseEnv({ NODE_ENV: 'test' });

function rawMatch(overrides = {}) {
  return {
    id: 'provider-1',
    name: 'Mumbai Indians vs Chennai Super Kings',
    matchType: 't20',
    status: 'Live',
    matchStarted: true,
    venue: 'Wankhede Stadium',
    dateTimeGMT: '2026-12-23T09:30:00',
    teams: ['Mumbai Indians', 'Chennai Super Kings'],
    score: [
      { team: 'Mumbai Indians', inning: 'Mumbai Indians Innings', r: 120, w: 3, o: '14.2' },
    ],
    ...overrides,
  };
}

function rawScorecard(overrides = {}) {
  return {
    id: 'provider-1',
    scorecard: [
      {
        inning: 'Mumbai Indians Innings',
        batting: [
          { batsman: { name: 'R Sharma' }, r: 50, b: 30, '4s': 4, '6s': 2 },
          { batsman: { name: 'S Yadav' }, r: 33, b: 21, '4s': 2, '6s': 1 },
        ],
        bowling: [{ bowler: 'M Pathirana', o: '4', r: 24, w: 2 }],
      },
    ],
    ...overrides,
  };
}

function rawCommentary() {
  return {
    id: 'provider-1',
    bbb: [
      {
        id: 'ball-1',
        over: '14.2',
        bat: 'R Sharma',
        bowl: 'M Pathirana',
        runs: 4,
        wickets: 0,
        text: 'FOUR! R Sharma drives through the covers.',
      },
    ],
  };
}

function createFakeProvider({
  currentMatches = async () => ({ data: [rawMatch()], info: {} }),
  scorecard = async () => ({ data: rawScorecard(), info: {} }),
  commentary = async () => ({ data: rawCommentary(), info: {} }),
} = {}) {
  return {
    provider: 'cricketdata',
    isEnabled: () => true,
    isConfigured: () => true,
    isReady: () => true,
    notReadyReason: () => null,
    fetchCurrentMatches: vi.fn(currentMatches),
    fetchScorecard: vi.fn(scorecard),
    fetchBallByBall: vi.fn(commentary),
  };
}

describe('CricketData external match integration (PGlite)', () => {
  let testDb;

  beforeEach(async () => {
    testDb = await createTestDatabase();
    await runMigrations({ pool: testDb.pool, logger: silentLogger });
  }, 120000);

  afterEach(async () => {
    await testDb?.close();
    testDb = null;
  });

  function createService({
    provider = createFakeProvider(),
    secondaryProvider = null,
    quotaNow,
    publish = () => {},
    dailyLimit = 100,
  } = {}) {
    const repository = createExternalMatchesRepository(testDb.pool);
    const quota = createCricketApiQuota({
      pool: testDb.pool,
      now: quotaNow ? () => quotaNow() : undefined,
    });
    const secondaryQuota = secondaryProvider
      ? createCricketApiQuota({
          pool: testDb.pool,
          provider: 'opencricket',
          now: quotaNow ? () => quotaNow() : undefined,
        })
      : null;
    const service = createExternalMatchesService({
      provider,
      secondaryProvider,
      repository,
      quota,
      secondaryQuota,
      publish,
      logger: silentLogger,
      dailyLimit,
    });
    return { provider, repository, quota, service };
  }

  it('stores external matches without touching simulator tables, deduplicates ids and publishes once', async () => {
    const sent = [];
    const hub = new MatchHub();
    let provider = createFakeProvider();
    const events = [];
    const publish = (matchId, event) => {
      events.push({ matchId, event });
      hub.broadcast(matchId, event);
    };
    const { service, repository } = createService({ provider, publish });

    const first = await service.syncOnce();
    expect(first).toMatchObject({ ok: true, synced: 1, changed: 3, scorecards: 1, commentary: 1 });
    expect(provider.fetchCurrentMatches).toHaveBeenCalledTimes(1);
    expect(provider.fetchScorecard).toHaveBeenCalledWith('provider-1');
    expect(provider.fetchBallByBall).toHaveBeenCalledWith('provider-1');

    const rows = await repository.listMatches();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      provider: 'cricketdata',
      provider_match_id: 'provider-1',
      data_source: 'external',
      provider_sync_status: 'synced',
      commentary_available: true,
    });
    expect(rows[0].scorecard.innings).toHaveLength(1);
    expect(rows[0].commentary).toHaveLength(1);

    const simulated = await testDb.db.query('select count(*)::int as count from matches');
    expect(simulated.rows[0].count).toBe(0);
    const externalEvents = events.filter((entry) => entry.event.type === 'external_match');
    expect(externalEvents.length).toBeGreaterThanOrEqual(1);
    expect(externalEvents[0].event).toMatchObject({
      type: 'external_match',
      data_source: 'external',
      provider_match_id: 'provider-1',
      overs: '14.2',
      wickets: 3,
    });
    expect(externalEvents[0].event).not.toHaveProperty('seq');

    const duplicate = await service.syncOnce();
    expect(duplicate).toMatchObject({ ok: true, synced: 1, changed: 0 });

    const fakeClient = {
      ws: { readyState: 1, send: (payload) => sent.push(JSON.parse(payload)) },
      replaying: false,
    };
    hub.add(rows[0].id, fakeClient);

    provider = createFakeProvider({
      currentMatches: async () => ({
        data: [
          rawMatch({
            score: [
              { team: 'Mumbai Indians', inning: 'Mumbai Indians Innings', r: 150, w: 4, o: '17.0' },
            ],
          }),
        ],
        info: {},
      }),
    });
    const changedService = createService({ provider, publish }).service;
    const changed = await changedService.syncOnce();
    expect(changed).toMatchObject({ ok: true, synced: 1, changed: 1 });

    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      type: 'external_match',
      data_source: 'external',
      matchId: rows[0].id,
      provider_match_id: 'provider-1',
      overs: '17.0',
    });
    expect(sent[0]).not.toHaveProperty('seq');
  });

  it('persists the daily quota, stops provider requests once exhausted and keeps cached matches readable', async () => {
    let quotaNow = new Date('2026-12-23T10:00:00Z');
    const provider = createFakeProvider();
    const { service } = createService({
      provider,
      quotaNow: () => quotaNow,
      dailyLimit: 3,
    });

    expect(await service.syncOnce()).toMatchObject({ ok: true, synced: 1 });
    expect(provider.fetchCurrentMatches).toHaveBeenCalledTimes(1);
    expect(provider.fetchScorecard).toHaveBeenCalledTimes(1);
    expect(provider.fetchBallByBall).toHaveBeenCalledTimes(1);

    const blocked = await service.syncOnce();
    expect(blocked).toMatchObject({ ok: false, error: 'QUOTA_EXHAUSTED' });
    expect(provider.fetchCurrentMatches).toHaveBeenCalledTimes(1);

    const list = await service.listForApi();
    expect(list.provider.status).toBe('quota_exhausted');
    expect(list.provider.quota).toMatchObject({ used: 3, limit: 3, exhausted: true });
    expect(list.stale).toBe(true);
    expect(list.matches).toHaveLength(1);
    expect(list.matches[0].score[0]).toMatchObject({ runs: 120, wickets: 3, overs: '14.2' });

    quotaNow = new Date('2026-12-24T00:01:00Z');
    expect(await service.syncOnce()).toMatchObject({ ok: true });
    expect(provider.fetchCurrentMatches).toHaveBeenCalledTimes(2);
  });

  it('treats unavailable ball-by-ball commentary as an explicit degraded state', async () => {
    const provider = createFakeProvider({
      commentary: async () => {
        throw new CricketProviderError(
          'FEATURE_UNAVAILABLE',
          'This endpoint is not available on the configured plan.',
        );
      },
    });
    const { service, repository } = createService({ provider });

    const result = await service.syncOnce();
    expect(result).toMatchObject({ ok: true, commentary: 0 });

    const row = (await repository.listMatches())[0];
    expect(row.commentary_available).toBe(false);
    expect(row.commentary_status).toBe('unavailable');
    expect(row.commentary).toBeNull();

    const commentary = await service.getCommentary(row.id);
    expect(commentary).toMatchObject({
      available: false,
      status: 'unavailable',
      reason: 'not_available',
      commentary: [],
    });
  });

  it('switches to OpenCricket after CricketData quota or outage and preserves Starter-plan commentary state', async () => {
    const primary = createFakeProvider({
      currentMatches: async () => {
        throw new CricketProviderError('QUOTA_EXCEEDED', 'CricketData quota exhausted.');
      },
    });
    const secondary = {
      provider: 'opencricket',
      isEnabled: () => true,
      isConfigured: () => true,
      isReady: () => true,
      notReadyReason: () => null,
      capabilities: {
        currentMatches: true,
        matchDetails: true,
        scorecards: true,
        liveScores: false,
        ballByBall: false,
      },
      fetchCurrentMatches: vi.fn(async () => ({
        data: [
          {
            id: 'match_cs_1',
            event_name: 'India vs Australia',
            format: 'T20',
            date: '2026-12-23',
            status: 'live',
            result: '',
            teams: [{ name: 'India' }, { name: 'Australia' }],
            innings: [
              { number: 1, team: 'India', total: { runs: 165, wickets: 4, overs: '18.2', balls: 110 } },
            ],
          },
        ],
      })),
      fetchScorecard: vi.fn(async () => ({
        data: [
          {
            team: 'India',
            batting: [{ name: 'R Sharma', runs: 50, balls: 30 }],
            bowling: [],
          },
        ],
      })),
    };

    const { service, repository } = createService({ provider: primary, secondaryProvider: secondary });
    const result = await service.syncOnce();
    expect(result).toMatchObject({ ok: true, synced: 1 });
    expect(primary.fetchCurrentMatches).toHaveBeenCalledTimes(1);
    expect(secondary.fetchCurrentMatches).toHaveBeenCalledTimes(1);

    const rows = await repository.listMatches();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      provider: 'opencricket',
      provider_match_id: 'match_cs_1',
      commentary_available: false,
    });
    expect(rows[0].commentary_status).toBe('unavailable');

    const status = await service.getProviderStatus();
    expect(status).toMatchObject({
      provider: 'opencricket',
      active_provider: 'opencricket',
      status: 'ok',
    });
  });

  it('switches to OpenCricket when the local daily quota is already exhausted', async () => {
    const primary = createFakeProvider();
    const secondary = {
      provider: 'opencricket',
      isEnabled: () => true,
      isConfigured: () => true,
      isReady: () => true,
      notReadyReason: () => null,
      capabilities: {
        currentMatches: true,
        matchDetails: true,
        scorecards: true,
        liveScores: false,
        ballByBall: false,
      },
      fetchCurrentMatches: vi.fn(async () => ({
        data: [
          {
            id: 'match_cs_1',
            format: 'T20',
            date: '2026-12-19',
            result: 'India won',
            teams: [
              { id: 'team_cs_india', name: 'India' },
              { id: 'team_cs_australia', name: 'Australia' },
            ],
            innings: [{ number: 1, team_id: 'team_cs_india', runs: 180, wickets: 6, overs: '20' }],
          },
        ],
      })),
      fetchScorecard: vi.fn(async () => ({ data: [] })),
    };

    const { service, repository } = createService({
      provider: primary,
      secondaryProvider: secondary,
      dailyLimit: 3,
    });

    const first = await service.syncOnce();
    expect(first).toMatchObject({ ok: true });
    expect(primary.fetchCurrentMatches).toHaveBeenCalledTimes(1);
    expect(secondary.fetchCurrentMatches).not.toHaveBeenCalled();

    const second = await service.syncOnce();
    expect(second).toMatchObject({ ok: true, synced: 1 });
    expect(primary.fetchCurrentMatches).toHaveBeenCalledTimes(1);
    expect(secondary.fetchCurrentMatches).toHaveBeenCalledTimes(1);

    const rows = await repository.listMatches();
    const openCricketRow = rows.find((row) => row.provider === 'opencricket');
    expect(openCricketRow).toMatchObject({
      provider_match_id: 'match_cs_1',
      status: 'completed',
      name: 'India vs Australia',
    });
    expect(openCricketRow.score[0]).toMatchObject({
      team: 'India',
      runs: 180,
      wickets: 6,
      overs: '20',
    });

    const status = await service.getProviderStatus();
    expect(status).toMatchObject({
      provider: 'opencricket',
      active_provider: 'opencricket',
      status: 'ok',
    });
  });

  it('degrades cached rows honestly when the provider list request fails', async () => {
    let fail = false;
    const provider = createFakeProvider({
      currentMatches: async () => {
        if (fail) throw new CricketProviderError('NETWORK', 'Unable to reach CricketData API.');
        return { data: [rawMatch()], info: {} };
      },
    });
    const { service } = createService({ provider });

    await service.syncOnce();
    fail = true;
    const failed = await service.syncOnce();
    expect(failed).toMatchObject({ ok: false, error: 'NETWORK' });

    const status = await service.getProviderStatus();
    expect(status.status).toBe('unavailable');
    expect(status.last_error_code).toBe('NETWORK');

    const list = await service.listForApi();
    expect(list.provider.status).toBe('unavailable');
    expect(list.stale).toBe(true);
    expect(list.matches).toHaveLength(1);
    expect(list.matches[0].provider_sync_status).toBe('unavailable');
  });

  it('serves external match routes with no-store caching and honest 404s', async () => {
    const { service, repository } = createService();
    await service.syncOnce();
    const row = (await repository.listMatches())[0];
    const app = createApp({
      config: testConfig,
      logger: silentLogger,
      staticDir: missingStaticDir,
      externalMatchesService: service,
    });

    const list = await request(app).get('/api/external-matches');
    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toBe('no-store');
    expect(list.body.provider.status).toBe('ok');
    expect(list.body.matches[0]).toMatchObject({
      id: row.id,
      data_source: 'external',
      simulated: false,
      provider_match_id: 'provider-1',
    });

    const providerStatus = await request(app).get('/api/external-matches/provider-status');
    expect(providerStatus.status).toBe(200);
    expect(providerStatus.body.provider.provider).toBe('cricketdata');

    const detail = await request(app).get(`/api/external-matches/${row.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.match.id).toBe(row.id);
    expect(detail.body.provider.quota.used).toBe(3);

    const scorecard = await request(app).get(`/api/external-matches/${row.id}/scorecard`);
    expect(scorecard.status).toBe(200);
    expect(scorecard.body).toMatchObject({ available: true, data_source: 'external' });
    expect(scorecard.body.scorecard.innings[0].batting[0].name).toBe('R Sharma');

    const commentary = await request(app).get(`/api/external-matches/${row.id}/commentary`);
    expect(commentary.status).toBe(200);
    expect(commentary.body.available).toBe(true);
    expect(commentary.body.commentary[0].commentary).toContain('FOUR');

    expect((await request(app).get('/api/external-matches/missing')).status).toBe(404);
    expect((await request(app).get('/api/external-matches/missing/scorecard')).status).toBe(404);
    expect((await request(app).get('/api/external-matches/missing/commentary')).status).toBe(404);
  });

  it('returns 503 for external routes when the service is not available', async () => {
    const app = createApp({
      config: testConfig,
      logger: silentLogger,
      staticDir: missingStaticDir,
    });

    const res = await request(app).get('/api/external-matches');
    expect(res.status).toBe(503);
    expect(res.headers['content-type']).toMatch(/application\/json/);
  });

  it('does not call the provider while disabled and reports a safe status', async () => {
    const provider = createFakeProvider();
    provider.isEnabled = () => false;
    provider.notReadyReason = () => 'disabled';
    const repository = createExternalMatchesRepository(testDb.pool);
    const quota = createCricketApiQuota({ pool: testDb.pool });
    const service = createExternalMatchesService({
      provider,
      repository,
      quota,
      logger: silentLogger,
    });

    const result = await service.syncOnce();
    expect(result).toMatchObject({ ok: false, skipped: true, reason: 'disabled' });
    expect(provider.fetchCurrentMatches).not.toHaveBeenCalled();

    const list = await service.listForApi();
    expect(list.matches).toEqual([]);
    expect(list.provider.status).toBe('disabled');
    expect(list.provider.ready).toBe(false);
  });
});
