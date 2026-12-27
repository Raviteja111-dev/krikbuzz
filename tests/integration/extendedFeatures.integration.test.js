import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { runSeed } from '../../server/src/db/seed.js';
import { createMatchesRepository } from '../../server/src/repositories/matches.repository.js';
import { createExternalMatchesRepository } from '../../server/src/repositories/externalMatches.repository.js';
import { createAnalyticsService } from '../../server/src/services/analytics.service.js';
import { createPlayersService } from '../../server/src/services/players.service.js';
import { createTournamentsService } from '../../server/src/services/tournaments.service.js';
import { createApp } from '../../server/src/app.js';
import { parseEnv } from '../../server/src/config/env.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };
const missingStaticDir = path.resolve('tests', '.missing-static-dir');
const testConfig = parseEnv({ NODE_ENV: 'test' });

async function insertExternalMatch(db, overrides = {}) {
  const row = {
    provider: 'cricketdata',
    provider_match_id: overrides.provider_match_id ?? `provider-${Math.random().toString(36).slice(2)}`,
    name: 'Mumbai Indians vs Chennai Super Kings',
    match_type: 't20',
    status: 'completed',
    provider_status: 'Mumbai Indians won by 5 wickets',
    venue: 'Wankhede Stadium',
    match_date: '2026-12-20',
    start_time: '2026-12-20T09:30:00.000Z',
    teams: ['Mumbai Indians', 'Chennai Super Kings'],
    score: [
      { team: 'Mumbai Indians', inning: 'Mumbai Indians Innings', r: 180, w: 5, o: '20' },
      { team: 'Chennai Super Kings', inning: 'Chennai Super Kings Innings', r: 176, w: 9, o: '20' },
    ],
    scorecard: null,
    commentary: null,
    commentary_available: false,
    commentary_status: 'not_synced',
    series_id: 'ipl-2026',
    series_name: 'Indian Premier League 2026',
    ...overrides,
  };
  const result = await db.query(
    `insert into external_matches (
       provider, provider_match_id, name, match_type, status, provider_status, venue,
       match_date, start_time, teams, score, scorecard, commentary, commentary_available,
       commentary_status, series_id, series_name
     ) values (
       $1, $2, $3, $4, $5, $6, $7,
       $8, $9, $10::jsonb, $11::jsonb, $12::jsonb, $13::jsonb, $14,
       $15, $16, $17
     ) returning id`,
    [
      row.provider,
      row.provider_match_id,
      row.name,
      row.match_type,
      row.status,
      row.provider_status,
      row.venue,
      row.match_date,
      row.start_time,
      JSON.stringify(row.teams),
      JSON.stringify(row.score),
      row.scorecard === null ? null : JSON.stringify(row.scorecard),
      row.commentary === null ? null : JSON.stringify(row.commentary),
      row.commentary_available,
      row.commentary_status,
      row.series_id,
      row.series_name,
    ],
  );
  return result.rows[0].id;
}

describe('extended features API integration (PGlite)', () => {
  let testDb;
  let externalRepo;
  let app;

  beforeEach(async () => {
    testDb = await createTestDatabase();
    await runMigrations({ pool: testDb.pool, logger: silentLogger });
    await runSeed({ pool: testDb.pool, logger: silentLogger });
    const matchesRepo = createMatchesRepository(testDb.pool);
    externalRepo = createExternalMatchesRepository(testDb.pool);
    const analyticsService = createAnalyticsService({
      pool: testDb.pool,
      externalMatchesRepository: externalRepo,
      logger: silentLogger,
    });
    const playersService = createPlayersService({ pool: testDb.pool, logger: silentLogger });
    const tournamentsService = createTournamentsService({
      pool: testDb.pool,
      externalMatchesRepository: externalRepo,
      matchesRepository: matchesRepo,
      logger: silentLogger,
    });
    const externalMatchesService = {
      async getMatch(id) {
        return externalRepo.findById(id);
      },
      async getProviderStatus() {
        return { configured: true };
      },
    };
    app = createApp({
      config: testConfig,
      logger: silentLogger,
      staticDir: missingStaticDir,
      matchesService: matchesRepo,
      externalMatchesService,
      analyticsService,
      playersService,
      tournamentsService,
    });
  }, 120000);

  afterEach(async () => {
    await testDb?.close();
    testDb = null;
  });

  it('serves detailed match share summaries for simulated and external matches', async () => {
    const simulated = await request(app).get('/api/matches/live-2/share');
    expect(simulated.status).toBe(200);
    expect(simulated.headers['cache-control']).toBe('no-store');
    expect(simulated.body).toMatchObject({
      available: true,
      source: 'simulated',
      match_id: 'live-2',
      path: '/match/live-2',
    });
    expect(simulated.body.scores.length).toBeGreaterThan(0);
    expect(simulated.body.text).toContain('Shared from Krikbuzz Live');
    expect((await request(app).get('/api/matches/missing/share')).status).toBe(404);

    const externalId = await insertExternalMatch(testDb.db, {
      provider_match_id: 'external-share-1',
      scorecard: {
        innings: [
          {
            inning: 'Mumbai Indians Innings',
            batting: [{ name: 'R Sharma', runs: 82, balls: 48, is_out: true }],
            bowling: [{ name: 'M Pathirana', overs: '4', runs: 30, wickets: 1 }],
          },
        ],
      },
    });
    const external = await request(app).get(`/api/external-matches/${externalId}/share`);
    expect(external.status).toBe(200);
    expect(external.headers['cache-control']).toBe('no-store');
    expect(external.body).toMatchObject({
      available: true,
      source: 'external',
      match_id: externalId,
      path: `/external-match/${externalId}`,
      provider: 'cricketdata',
    });
    expect(external.body.scores).toHaveLength(2);
    expect(external.body.performers.top_batter).toEqual({ name: 'R Sharma', runs: 82, balls: 48 });
    expect(external.body.text).toContain('Mumbai Indians won by 5 wickets');
    expect((await request(app).get('/api/external-matches/missing/share')).status).toBe(404);
  });

  it('returns match analytics for simulated seeds and unavailable states without fabricating data', async () => {
    const live = await request(app).get('/api/matches/live-2/analytics');
    expect(live.status).toBe(200);
    expect(live.headers['cache-control']).toBe('no-store');
    expect(live.body).toMatchObject({
      available: true,
      source: 'simulated',
      match_id: 'live-2',
    });
    expect(live.body.notes.join(' ')).toContain('not official');
    expect(live.body.win_probability.available).toBe(true);
    expect(live.body.win_probability.label).toContain('not official');
    expect(live.body.run_rate.available).toBe(true);
    expect(live.body.momentum.available).toBe(true);
    expect(live.body.over_by_over.available).toBe(true);
    expect(live.body.run_rate.by_innings[0].points.length).toBeGreaterThan(0);

    const completed = await request(app).get('/api/matches/completed-1/analytics');
    expect(completed.status).toBe(200);
    expect(completed.body.win_probability.available).toBe(false);
    expect(completed.body.win_probability.reason).toMatch(/result is final/i);

    const idle = await request(app).get('/api/matches/demo/analytics');
    expect(idle.status).toBe(200);
    expect(idle.body.win_probability.available).toBe(false);
    expect(idle.body.run_rate.available).toBe(false);

    expect((await request(app).get('/api/matches/missing/analytics')).status).toBe(404);
  });

  it('calculates external analytics from stored scores and partial commentary', async () => {
    const commentary = [
      {
        inning: 'Australia Innings',
        over: '13.1',
        runs: 1,
        wickets: 0,
        batter: 'S Smith',
        bowler: 'J Bumrah',
        commentary: 'Single taken.',
      },
      {
        inning: 'Australia Innings',
        over: '13.2',
        runs: 4,
        wickets: 0,
        batter: 'S Smith',
        bowler: 'J Bumrah',
        commentary: 'FOUR!',
      },
      {
        inning: 'Australia Innings',
        over: '13.3',
        runs: 0,
        wickets: 1,
        batter: 'S Smith',
        bowler: 'J Bumrah',
        commentary: 'OUT! Caught behind.',
      },
      {
        inning: 'Australia Innings',
        over: '14.1',
        runs: 6,
        wickets: 0,
        batter: 'G Maxwell',
        bowler: 'J Bumrah',
        commentary: 'SIX!',
      },
    ];
    const liveId = await insertExternalMatch(testDb.db, {
      provider_match_id: 'external-analytics-live',
      name: 'India vs Australia',
      status: 'live',
      provider_status: 'Australia need 31 runs in 36 balls',
      series_id: 'bilateral-t20-2026',
      series_name: 'Bilateral T20 Series 2026',
      teams: ['India', 'Australia'],
      score: [
        { team: 'India', inning: 'India Innings', r: 150, w: 4, o: '16' },
        { team: 'Australia', inning: 'Australia Innings', r: 120, w: 5, o: '14' },
      ],
      commentary,
      commentary_available: true,
      commentary_status: 'synced',
    });

    const analytics = await request(app).get(`/api/external-matches/${liveId}/analytics`);
    expect(analytics.status).toBe(200);
    expect(analytics.body).toMatchObject({
      available: true,
      source: 'external',
      match_id: liveId,
      provider: 'cricketdata',
    });
    expect(analytics.body.win_probability.available).toBe(true);
    expect(analytics.body.win_probability.chasing_team).toBe('Australia');
    expect(analytics.body.data_quality.partial).toBe(true);
    expect(analytics.body.data_quality.commentary_deliveries).toBe(4);
    expect(analytics.body.over_by_over.available).toBe(true);
    expect(analytics.body.over_by_over.partial).toBe(true);
    expect(analytics.body.run_rate.available).toBe(true);
    expect(analytics.body.momentum.available).toBe(true);

    const withoutCommentaryId = await insertExternalMatch(testDb.db, {
      provider_match_id: 'external-analytics-no-commentary',
      status: 'live',
      score: [{ team: 'Mumbai Indians', inning: 'Mumbai Indians Innings', r: 80, w: 2, o: '10' }],
    });
    const noCommentary = await request(app).get(
      `/api/external-matches/${withoutCommentaryId}/analytics`,
    );
    expect(noCommentary.status).toBe(200);
    expect(noCommentary.body.win_probability.available).toBe(true);
    expect(noCommentary.body.over_by_over.available).toBe(false);
    expect(noCommentary.body.run_rate.available).toBe(false);

    const noScoreId = await insertExternalMatch(testDb.db, {
      provider_match_id: 'external-analytics-no-score',
      status: 'upcoming',
      score: [],
    });
    const noScore = await request(app).get(`/api/external-matches/${noScoreId}/analytics`);
    expect(noScore.status).toBe(200);
    expect(noScore.body.available).toBe(false);
    expect(noScore.body.reason).toMatch(/No provider score/i);
    expect((await request(app).get('/api/external-matches/missing/analytics')).status).toBe(404);
  });

  it('aggregates player profiles, format splits and comparisons from stored scorecards', async () => {
    await insertExternalMatch(testDb.db, {
      provider_match_id: 'players-match-1',
      provider_status: 'Mumbai Indians won by 5 wickets',
      scorecard: {
        innings: [
          {
            inning: 'Mumbai Indians Innings',
            batting: [
              { name: 'R Sharma', runs: 50, balls: 30, fours: 6, sixes: 2, is_out: true, dismissal: 'caught' },
              { name: 'S Yadav', runs: 30, balls: 20, fours: 3, sixes: 1, is_out: false, dismissal: 'not out' },
            ],
            bowling: [
              { name: 'J Bumrah', overs: '4', runs: 24, wickets: 3, maidens: 0 },
              { name: 'R Jadeja', overs: '4', runs: 30, wickets: 1, maidens: 0 },
            ],
          },
        ],
      },
    });
    await insertExternalMatch(testDb.db, {
      provider_match_id: 'players-match-2',
      name: 'Chennai Super Kings vs Mumbai Indians',
      provider_status: 'Chennai Super Kings won by 10 runs',
      teams: ['Chennai Super Kings', 'Mumbai Indians'],
      score: [
        { team: 'Chennai Super Kings', inning: 'Chennai Super Kings Innings', r: 190, w: 6, o: '20' },
        { team: 'Mumbai Indians', inning: 'Mumbai Indians Innings', r: 180, w: 8, o: '20' },
      ],
      scorecard: {
        innings: [
          {
            inning: 'Mumbai Indians Innings',
            batting: [
              { name: 'R Sharma', runs: 75, balls: 45, fours: 8, sixes: 3, is_out: false, dismissal: 'not out' },
            ],
            bowling: [
              { name: 'J Bumrah', overs: '4', runs: 20, wickets: 5, maidens: 0 },
            ],
          },
        ],
      },
    });

    const list = await request(app).get('/api/players?q=Sharma');
    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toBe('no-store');
    expect(list.body.players.map((player) => player.name)).toContain('R Sharma');
    expect(list.body.source_note).toMatch(/stored by Krikbuzz/i);

    const simulatedSearch = await request(app).get('/api/players?q=Rohan');
    expect(simulatedSearch.status).toBe(200);
    expect(simulatedSearch.body.players.some((player) => player.name === 'Rohan Mehta')).toBe(true);

    const profile = await request(app).get('/api/players/R%20Sharma');
    expect(profile.status).toBe(200);
    expect(profile.body).toMatchObject({
      found: true,
      name: 'R Sharma',
      matches: 2,
    });
    expect(profile.body.batting).toMatchObject({
      innings: 2,
      runs: 125,
      balls: 75,
      fours: 14,
      sixes: 5,
      dismissals: 1,
      not_outs: 1,
      highest_score: 75,
      highest_not_out: true,
      fifties: 2,
      hundreds: 0,
    });
    expect(profile.body.batting.average).toBe(125);
    expect(profile.body.metadata.available).toBe(false);
    expect(profile.body.format_splits[0]).toMatchObject({
      format: 'T20',
      matches: 2,
      batting: { runs: 125, fifties: 2 },
    });

    const bowler = await request(app).get('/api/players/J%20Bumrah');
    expect(bowler.body.bowling).toMatchObject({
      innings: 2,
      balls: 48,
      runs: 44,
      wickets: 8,
      five_wickets: 1,
      best: { wickets: 5, runs: 20, figures: '5/20' },
    });

    const missing = await request(app).get('/api/players/Unknown%20Player');
    expect(missing.status).toBe(404);
    expect(missing.body).toMatchObject({ available: false });

    const compare = await request(app).get('/api/players/compare?a=R%20Sharma&b=S%20Yadav');
    expect(compare.status).toBe(200);
    expect(compare.body.available).toBe(true);
    expect(compare.body.comparison.find((row) => row.key === 'runs')).toMatchObject({
      a: 125,
      b: 30,
      winner: 'a',
    });
    expect(compare.body.comparison.find((row) => row.key === 'fifties')).toMatchObject({ a: 2, b: 0 });

    const comparePost = await request(app)
      .post('/api/players/compare')
      .send({ player_a: 'R Sharma', player_b: 'Nobody' });
    expect(comparePost.status).toBe(200);
    expect(comparePost.body.available).toBe(false);
    expect(comparePost.body.missing).toEqual(['Nobody']);
    expect((await request(app).get('/api/players/compare?a=R%20Sharma')).status).toBe(400);
  });

  it('builds tournament lists and calculated points tables with explicit unofficial labels', async () => {
    await insertExternalMatch(testDb.db, {
      provider_match_id: 'league-1',
      name: 'Mumbai Indians vs Chennai Super Kings',
      provider_status: 'Mumbai Indians won by 5 wickets',
      score: [
        { team: 'Mumbai Indians', inning: 'Mumbai Indians Innings', r: 180, w: 5, o: '20' },
        { team: 'Chennai Super Kings', inning: 'Chennai Super Kings Innings', r: 176, w: 9, o: '20' },
      ],
    });
    await insertExternalMatch(testDb.db, {
      provider_match_id: 'league-2',
      name: 'Chennai Super Kings vs Royal Challengers Bengaluru',
      provider_status: 'Chennai Super Kings won by 10 runs',
      teams: ['Chennai Super Kings', 'Royal Challengers Bengaluru'],
      score: [
        { team: 'Chennai Super Kings', inning: 'Chennai Super Kings Innings', r: 190, w: 6, o: '20' },
        { team: 'Royal Challengers Bengaluru', inning: 'Royal Challengers Bengaluru Innings', r: 180, w: 8, o: '20' },
      ],
    });
    await insertExternalMatch(testDb.db, {
      provider_match_id: 'league-3',
      name: 'Mumbai Indians vs Royal Challengers Bengaluru',
      status: 'upcoming',
      provider_status: '',
      score: [],
    });
    await insertExternalMatch(testDb.db, {
      provider_match_id: 'league-final',
      name: 'Indian Premier League Final',
      status: 'upcoming',
      provider_status: '',
      teams: ['Mumbai Indians', 'Chennai Super Kings'],
      score: [],
    });

    const list = await request(app).get('/api/tournaments');
    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toBe('no-store');
    expect(list.body.provider_standings.available).toBe(false);
    expect(list.body.provider_standings.reason).toMatch(/calculated from stored completed matches/i);
    const ipl = list.body.tournaments.find((item) => item.id === 'series-ipl-2026');
    expect(ipl).toMatchObject({
      name: 'Indian Premier League 2026',
      source: 'external',
      official: false,
      counts: { matches: 4, completed: 2, live: 0, upcoming: 2 },
    });
    expect(list.body.tournaments.some((item) => item.id === 'krikbuzz-demo')).toBe(true);

    const detail = await request(app).get('/api/tournaments/series-ipl-2026');
    expect(detail.status).toBe(200);
    expect(detail.body).toMatchObject({
      id: 'series-ipl-2026',
      official: false,
      standings_source: 'calculated_from_completed_matches',
    });
    expect(detail.body.source_note).toMatch(/calculated from stored completed matches/i);
    expect(detail.body.standings.map((row) => row.team)).toEqual([
      'Mumbai Indians',
      'Chennai Super Kings',
      'Royal Challengers Bengaluru',
    ]);
    const chennai = detail.body.standings.find((row) => row.team === 'Chennai Super Kings');
    expect(chennai).toMatchObject({ position: 2, played: 2, won: 1, lost: 1, points: 2 });
    expect(chennai.net_run_rate).toBeCloseTo(0.15, 3);
    const mumbai = detail.body.standings.find((row) => row.team === 'Mumbai Indians');
    expect(mumbai.net_run_rate).toBeCloseTo(0.2, 3);
    expect(detail.body.fixtures).toHaveLength(2);
    expect(detail.body.completed_matches).toHaveLength(2);
    expect(detail.body.knockouts.map((match) => match.name)).toEqual(['Indian Premier League Final']);
    expect(detail.body.counts).toMatchObject({ matches: 4, completed: 2, fixtures: 2 });
    expect(detail.body.counts.knockouts).toBe(1);

    expect((await request(app).get('/api/tournaments/missing')).status).toBe(404);
  });
});
