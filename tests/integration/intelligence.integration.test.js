import { randomUUID } from 'node:crypto';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { runSeed } from '../../server/src/db/seed.js';
import { createMatchesRepository } from '../../server/src/repositories/matches.repository.js';
import { createExternalMatchesRepository } from '../../server/src/repositories/externalMatches.repository.js';
import { createPlayersService } from '../../server/src/services/players.service.js';
import { createTournamentsService } from '../../server/src/services/tournaments.service.js';
import { createIntelligenceService } from '../../server/src/services/intelligence.service.js';
import { createApp } from '../../server/src/app.js';
import { parseEnv } from '../../server/src/config/env.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };
const missingStaticDir = path.resolve('tests', '.missing-static-dir');
const testConfig = parseEnv({ NODE_ENV: 'test' });

async function addUser(db, label, role = 'fan') {
  const id = randomUUID();
  const name = `${label} User`;
  const email = `${label.toLowerCase()}-${id.slice(0, 8)}@example.com`;
  await db.query('insert into auth.users (id) values ($1)', [id]);
  await db.query(
    'insert into profiles (id, name, email, role) values ($1, $2, $3, $4)',
    [id, name, email, role],
  );
  return { id, name, email, role };
}

function createFakeAuth(users) {
  return {
    signup: vi.fn(),
    login: vi.fn(),
    getUserFromToken: vi.fn(async (token) => {
      const user = users[token];
      if (!user) {
        const error = new Error('Invalid or expired token.');
        error.name = 'AuthError';
        error.status = 401;
        throw error;
      }
      return user;
    }),
  };
}

async function insertExternalMatch(db, overrides = {}) {
  const row = {
    provider: 'cricketdata',
    provider_match_id: overrides.provider_match_id ?? `provider-${randomUUID().slice(0, 8)}`,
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
    series_id: 'ipl-2026',
    series_name: 'Indian Premier League 2026',
    ...overrides,
  };
  const result = await db.query(
    `insert into external_matches (
       provider, provider_match_id, name, match_type, status, provider_status, venue,
       match_date, start_time, teams, score, scorecard, series_id, series_name
     ) values (
       $1, $2, $3, $4, $5, $6, $7,
       $8, $9, $10::jsonb, $11::jsonb, $12::jsonb, $13, $14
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
      row.series_id,
      row.series_name,
    ],
  );
  return result.rows[0].id;
}

describe('cricket intelligence API integration (PGlite)', () => {
  let testDb;
  let app;
  let intelligenceService;
  let askService;
  let externalRepo;
  let playersService;
  let fanA;
  let fanB;
  let admin;
  let guest;

  beforeEach(async () => {
    testDb = await createTestDatabase();
    await runMigrations({ pool: testDb.pool, logger: silentLogger });
    await runSeed({ pool: testDb.pool, logger: silentLogger });
    const matchesRepo = createMatchesRepository(testDb.pool);
    externalRepo = createExternalMatchesRepository(testDb.pool);
    playersService = createPlayersService({ pool: testDb.pool, logger: silentLogger });
    const tournamentsService = createTournamentsService({
      pool: testDb.pool,
      externalMatchesRepository: externalRepo,
      matchesRepository: matchesRepo,
      logger: silentLogger,
    });
    intelligenceService = createIntelligenceService({
      pool: testDb.pool,
      matchesRepository: matchesRepo,
      externalMatchesRepository: externalRepo,
      playersService,
      tournamentsService,
      externalMatchesService: {
        async getMatch(id) {
          return externalRepo.findById(id);
        },
      },
      aiService: null,
      logger: silentLogger,
    });
    askService = {
      answerQuestion: vi.fn(async (matchId, body) => ({
        answer: `legacy:${matchId}:${String(body?.question ?? '').trim()}`,
        grounded: true,
        intent: 'runs',
      })),
    };
    fanA = await addUser(testDb.db, 'Asha');
    fanB = await addUser(testDb.db, 'Bhav');
    admin = await addUser(testDb.db, 'Admin', 'admin');
    guest = { id: randomUUID(), name: 'Guest User', email: 'guest@example.com', role: 'guest' };
    const authService = createFakeAuth({
      'fan-a': fanA,
      'fan-b': fanB,
      admin,
      guest,
    });
    app = createApp({
      config: testConfig,
      logger: silentLogger,
      staticDir: missingStaticDir,
      authService,
      matchesService: matchesRepo,
      externalMatchesService: {
        async getMatch(id) {
          return externalRepo.findById(id);
        },
        async getProviderStatus() {
          return { configured: true };
        },
      },
      playersService,
      tournamentsService,
      intelligenceService,
      askService,
    });
  }, 120000);

  afterEach(async () => {
    await testDb?.close();
    testDb = null;
  });

  function ask(token, body) {
    return request(app)
      .post('/api/intelligence/ask')
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  }

  it('protects intelligence routes and validates questions', async () => {
    expect((await request(app).post('/api/intelligence/ask').send({ question: 'hi' })).status).toBe(401);
    expect((await request(app).get('/api/intelligence/conversations')).status).toBe(401);

    const guestResponse = await ask('guest', { question: 'How many players are in a cricket team?' });
    expect(guestResponse.status).toBe(403);

    for (const body of [
      {},
      { question: '' },
      { question: '   ' },
      { question: 42 },
      { question: 'x'.repeat(501) },
    ]) {
      const response = await ask('fan-a', body);
      expect(response.status).toBe(400);
      expect(response.body.error).toBeTruthy();
    }

    const adminConversations = await request(app)
      .get('/api/intelligence/conversations')
      .set('Authorization', 'Bearer admin');
    expect(adminConversations.status).toBe(200);
    expect(adminConversations.body).toEqual({ conversations: [] });

    const existingRows = await testDb.db.query('select * from intelligence_conversations');
    expect(existingRows.rows).toHaveLength(0);
  });

  it('answers verified general cricket knowledge and is honest when no reference entry exists', async () => {
    const general = await ask('fan-a', {
      question: 'How many players are in a cricket team?',
    });
    expect(general.status).toBe(200);
    expect(general.headers['cache-control']).toBe('no-store');
    expect(general.body).toMatchObject({
      intent: 'general_cricket',
      grounded: true,
      data_available: true,
      needs_clarification: false,
      model: { used: false, name: null },
    });
    expect(general.body.answer).toContain('11 players');
    expect(general.body.sources).toEqual([
      expect.objectContaining({
        type: 'general_cricket_knowledge',
        provider: null,
        official: false,
      }),
    ]);
    expect(general.body.verified_context).toMatchObject({
      kind: 'general_cricket_knowledge',
      data_available: true,
      topic: 'players_per_team',
      verified_facts: { players_per_side: 11, substitute_fielder: true },
    });
    expect(general.body.conversation_id).toBeTruthy();

    const nrr = await ask('fan-a', {
      question: 'How is net run rate calculated?',
    });
    expect(nrr.status).toBe(200);
    expect(nrr.body.intent).toBe('general_cricket');
    expect(nrr.body.grounded).toBe(true);
    expect(nrr.body.answer).toContain('Net run rate');

    const unknown = await ask('fan-a', {
      question: 'What is the best cricket bat brand?',
    });
    expect(unknown.status).toBe(200);
    expect(unknown.body).toMatchObject({
      intent: 'general_cricket',
      grounded: false,
      data_available: false,
      sources: [],
    });
    expect(unknown.body.answer).toMatch(/verified cricket reference entry/i);
  });

  it('answers live matches, resolves match questions and clarifies ambiguous or missing matches', async () => {
    const live = await ask('fan-a', { question: 'What matches are live?' });
    expect(live.status).toBe(200);
    expect(live.body).toMatchObject({
      intent: 'live_matches',
      grounded: true,
      data_available: true,
    });
    expect(live.body.answer).toContain('Bengaluru Blazers');
    const liveIds = live.body.verified_context.matches.map((match) => match.id);
    expect(liveIds).toEqual(expect.arrayContaining(['demo', 'live-2']));
    expect(live.body.sources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ type: 'simulated_match_database', official: false }),
      ]),
    );

    const match = await ask('fan-a', {
      question: 'What is the score of Bengaluru Blazers vs Delhi Dynamos?',
    });
    expect(match.status).toBe(200);
    expect(match.body).toMatchObject({
      intent: 'match_info',
      grounded: true,
      data_available: true,
    });
    expect(match.body.entities).toMatchObject({ match_id: 'live-2', source: 'simulated' });
    expect(match.body.answer).toContain('Delhi Dynamos');
    expect(match.body.verified_context.match).toMatchObject({ id: 'live-2', source: 'simulated' });

    const missing = await ask('fan-a', {
      question: 'What is the score?',
      match_id: 'not-a-real-match',
    });
    expect(missing.status).toBe(200);
    expect(missing.body).toMatchObject({
      intent: 'match_info',
      grounded: false,
      data_available: false,
    });
    expect(missing.body.answer).toContain('not-a-real-match');

    const ambiguous = await ask('fan-a', { question: 'What is the score?' });
    expect(ambiguous.status).toBe(200);
    expect(ambiguous.body.intent).toBe('match_info');
    expect(ambiguous.body.needs_clarification).toBe(true);
    expect(ambiguous.body.clarification).toMatch(/which match do you mean/i);
    expect(ambiguous.body.options.length).toBeGreaterThan(1);
    expect(ambiguous.body.options.map((option) => option.id)).toEqual(
      expect.arrayContaining(['demo', 'live-2']),
    );
    expect(ambiguous.body.data_available).toBe(false);

    const followUp = await ask('fan-a', {
      question: 'Bengaluru Blazers',
      conversation_id: ambiguous.body.conversation_id,
    });
    expect(followUp.status).toBe(200);
    expect(followUp.body.conversation_id).toBe(ambiguous.body.conversation_id);
    expect(followUp.body).toMatchObject({
      intent: 'match_info',
      grounded: true,
      data_available: true,
      needs_clarification: false,
    });
    expect(followUp.body.entities).toMatchObject({ match_id: 'live-2' });
    expect(followUp.body.answer).toContain('Delhi Dynamos');
  });

  it('answers stored player profiles and comparisons and refuses unknown players honestly', async () => {
    await insertExternalMatch(testDb.db, {
      provider_match_id: 'intel-player-1',
      scorecard: {
        innings: [
          {
            inning: 'Mumbai Indians Innings',
            batting: [
              { name: 'R Sharma', runs: 80, balls: 48, fours: 8, sixes: 4, is_out: true, dismissal: 'caught' },
              { name: 'S Yadav', runs: 30, balls: 20, fours: 3, sixes: 1, is_out: false, dismissal: 'not out' },
            ],
            bowling: [
              { name: 'J Bumrah', overs: '4', runs: 24, wickets: 3, maidens: 0 },
            ],
          },
        ],
      },
    });

    const profile = await ask('fan-a', {
      question: 'Show me the player profile of R Sharma',
    });
    expect(profile.status).toBe(200);
    expect(profile.body).toMatchObject({
      intent: 'player_profile',
      grounded: true,
      data_available: true,
    });
    expect(profile.body.entities).toMatchObject({ player: 'R Sharma' });
    expect(profile.body.answer).toContain('R Sharma');
    expect(profile.body.answer).toContain('80');
    expect(profile.body.verified_context.player).toMatchObject({
      name: 'R Sharma',
      matches: 1,
      batting: { runs: 80, balls: 48, fours: 8, sixes: 4, dismissals: 1, not_outs: 0 },
    });
    expect(profile.body.verified_context.player.metadata.available).toBe(false);
    expect(profile.body.sources[0]).toMatchObject({
      type: 'stored_player_aggregate',
      official: false,
    });

    const comparison = await ask('fan-a', {
      question: 'Compare R Sharma and S Yadav',
    });
    expect(comparison.status).toBe(200);
    expect(comparison.body).toMatchObject({
      intent: 'player_comparison',
      grounded: true,
      data_available: true,
    });
    expect(comparison.body.entities.players).toEqual(['R Sharma', 'S Yadav']);
    expect(comparison.body.answer).toContain('R Sharma');
    expect(comparison.body.answer).toContain('S Yadav');
    const runsRow = comparison.body.verified_context.comparison.find((row) => row.key === 'runs');
    expect(runsRow).toMatchObject({ a: 80, b: 30, winner: 'a' });

    const missingPlayer = await ask('fan-a', {
      question: 'Show me the player profile of Unknown Player',
    });
    expect(missingPlayer.status).toBe(200);
    expect(missingPlayer.body).toMatchObject({
      intent: 'player_profile',
      grounded: false,
      data_available: false,
    });
    expect(missingPlayer.body.answer).toMatch(/couldn't find stored scorecard data/i);
    expect(missingPlayer.body.answer).toContain('Unknown Player');

    const missingComparison = await ask('fan-a', {
      question: 'Compare R Sharma and Nobody Atall',
    });
    expect(missingComparison.status).toBe(200);
    expect(missingComparison.body.intent).toBe('player_comparison');
    expect(missingComparison.body.grounded).toBe(false);
    expect(missingComparison.body.data_available).toBe(false);
    expect(missingComparison.body.answer).toMatch(/couldn't find stored scorecard data/i);
  });

  it('answers tournament points tables and fixtures with calculated-not-official labelling', async () => {
    await insertExternalMatch(testDb.db, {
      provider_match_id: 'intel-standings-1',
    });
    await insertExternalMatch(testDb.db, {
      provider_match_id: 'intel-standings-2',
      name: 'Chennai Super Kings vs Royal Challengers Bengaluru',
      provider_status: 'Chennai Super Kings won by 10 runs',
      teams: ['Chennai Super Kings', 'Royal Challengers Bengaluru'],
      score: [
        { team: 'Chennai Super Kings', inning: 'Chennai Super Kings Innings', r: 190, w: 6, o: '20' },
        { team: 'Royal Challengers Bengaluru', inning: 'Royal Challengers Bengaluru Innings', r: 180, w: 8, o: '20' },
      ],
    });
    await insertExternalMatch(testDb.db, {
      provider_match_id: 'intel-standings-3',
      name: 'Mumbai Indians vs Royal Challengers Bengaluru',
      status: 'upcoming',
      provider_status: '',
      score: [],
    });

    const standings = await ask('fan-a', {
      question: 'Show me the Indian Premier League 2026 points table',
    });
    expect(standings.status).toBe(200);
    expect(standings.body).toMatchObject({
      intent: 'tournament_standings',
      grounded: true,
      data_available: true,
    });
    expect(standings.body.entities).toMatchObject({
      tournament_id: 'series-ipl-2026',
      tournament_name: 'Indian Premier League 2026',
    });
    expect(standings.body.answer).toContain('not official provider standings');
    expect(standings.body.answer).toContain('Mumbai Indians');
    expect(standings.body.answer).toContain('Chennai Super Kings');
    expect(standings.body.verified_context.tournament).toMatchObject({
      id: 'series-ipl-2026',
      official: false,
      standings_source: 'calculated_from_completed_matches',
    });
    expect(standings.body.sources[0]).toMatchObject({
      type: 'stored_tournament_calculation',
      official: false,
    });

    const fixtures = await ask('fan-a', {
      question: 'What are the upcoming fixtures in Indian Premier League 2026?',
    });
    expect(fixtures.status).toBe(200);
    expect(fixtures.body).toMatchObject({
      intent: 'tournament_fixtures',
      grounded: true,
      data_available: true,
    });
    expect(fixtures.body.answer).toContain('stored fixtures');
    expect(fixtures.body.answer).toContain('Mumbai Indians vs Royal Challengers Bengaluru');
    expect(fixtures.body.verified_context.tournament.fixtures).toHaveLength(1);

    const ambiguous = await ask('fan-a', { question: 'Show me the points table' });
    expect(ambiguous.status).toBe(200);
    expect(ambiguous.body.needs_clarification).toBe(true);
    expect(ambiguous.body.options.map((option) => option.id)).toEqual(
      expect.arrayContaining(['series-ipl-2026', 'krikbuzz-demo']),
    );

    const resolved = await ask('fan-a', {
      question: 'Indian Premier League 2026',
      conversation_id: ambiguous.body.conversation_id,
    });
    expect(resolved.status).toBe(200);
    expect(resolved.body.conversation_id).toBe(ambiguous.body.conversation_id);
    expect(resolved.body).toMatchObject({
      intent: 'tournament_standings',
      grounded: true,
      data_available: true,
    });
    expect(resolved.body.entities).toMatchObject({ tournament_id: 'series-ipl-2026' });
  });

  it('answers stored historical results without inferring unplayed matches', async () => {
    await insertExternalMatch(testDb.db, {
      provider_match_id: 'intel-history-1',
      name: 'Mumbai Indians vs Chennai Super Kings',
      provider_status: 'Mumbai Indians won by 5 wickets',
    });

    const simulatedHistory = await ask('fan-a', {
      question: 'Show me past results between Kolkata Kings and Rajasthan Rangers',
    });
    expect(simulatedHistory.status).toBe(200);
    expect(simulatedHistory.body).toMatchObject({
      intent: 'match_history',
      grounded: true,
      data_available: true,
    });
    expect(simulatedHistory.body.answer).toContain('Kolkata Kings');
    expect(simulatedHistory.body.verified_context.matches).toEqual([
      expect.objectContaining({ id: 'completed-1', source: 'simulated' }),
    ]);

    const externalHistory = await ask('fan-a', {
      question: 'Show me past results between Mumbai Indians and Chennai Super Kings',
    });
    expect(externalHistory.status).toBe(200);
    expect(externalHistory.body.intent).toBe('match_history');
    expect(externalHistory.body.grounded).toBe(true);
    expect(externalHistory.body.answer).toContain('Mumbai Indians');
    expect(externalHistory.body.sources).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'external_match_database',
          provider: 'cricketdata',
          official: false,
        }),
      ]),
    );

    const noHistory = await ask('fan-a', {
      question: 'Show me earlier results between Punjab Panthers and Hyderabad Hawks',
    });
    expect(noHistory.status).toBe(200);
    expect(noHistory.body.intent).toBe('match_history');
    expect(noHistory.body.grounded).toBe(false);
    expect(noHistory.body.data_available).toBe(false);
    expect(noHistory.body.answer).toMatch(/no completed matches/i);
  });

  it('persists conversations per user and isolates other users from them', async () => {
    const first = await ask('fan-a', {
      question: 'How many balls are in an over?',
    });
    expect(first.status).toBe(200);
    const conversationId = first.body.conversation_id;
    expect(conversationId).toBeTruthy();

    const second = await ask('fan-a', {
      question: 'What is a wide?',
      conversation_id: conversationId,
    });
    expect(second.status).toBe(200);
    expect(second.body.conversation_id).toBe(conversationId);

    const list = await request(app)
      .get('/api/intelligence/conversations')
      .set('Authorization', 'Bearer fan-a');
    expect(list.status).toBe(200);
    expect(list.headers['cache-control']).toBe('no-store');
    expect(list.body.conversations).toHaveLength(1);
    expect(list.body.conversations[0]).toMatchObject({ id: conversationId });
    expect(list.body.conversations[0].turns).toHaveLength(4);
    expect(list.body.conversations[0].turns.map((turn) => turn.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
    ]);
    expect(list.body.conversations[0].turns[0].content).toBe('How many balls are in an over?');
    expect(list.body.conversations[0].turns[2].content).toBe('What is a wide?');

    const detail = await request(app)
      .get(`/api/intelligence/conversations/${conversationId}`)
      .set('Authorization', 'Bearer fan-a');
    expect(detail.status).toBe(200);
    expect(detail.headers['cache-control']).toBe('no-store');
    expect(detail.body.conversation).toMatchObject({
      id: conversationId,
      user_id: fanA.id,
    });
    expect(detail.body.conversation.turns).toHaveLength(4);

    const otherList = await request(app)
      .get('/api/intelligence/conversations')
      .set('Authorization', 'Bearer fan-b');
    expect(otherList.status).toBe(200);
    expect(otherList.body.conversations).toEqual([]);

    const otherDetail = await request(app)
      .get(`/api/intelligence/conversations/${conversationId}`)
      .set('Authorization', 'Bearer fan-b');
    expect(otherDetail.status).toBe(404);

    const hijackAttempt = await ask('fan-b', {
      question: 'What is a no-ball?',
      conversation_id: conversationId,
    });
    expect(hijackAttempt.status).toBe(200);
    expect(hijackAttempt.body.conversation_id).not.toBe(conversationId);
    expect(hijackAttempt.body.intent).toBe('general_cricket');
    expect(hijackAttempt.body.grounded).toBe(true);

    const originalAfter = await request(app)
      .get(`/api/intelligence/conversations/${conversationId}`)
      .set('Authorization', 'Bearer fan-a');
    expect(originalAfter.body.conversation.turns).toHaveLength(4);

    const dbRows = await testDb.db.query(
      'select user_id, turns from intelligence_conversations order by user_id::text',
    );
    expect(dbRows.rows).toHaveLength(2);
    expect(dbRows.rows.filter((row) => row.user_id === fanA.id)).toHaveLength(1);
    expect(dbRows.rows.filter((row) => row.user_id === fanB.id)).toHaveLength(1);

    const missing = await request(app)
      .get(`/api/intelligence/conversations/${randomUUID()}`)
      .set('Authorization', 'Bearer fan-a');
    expect(missing.status).toBe(404);
  });

  it('leaves the legacy per-match /ask endpoint untouched', async () => {
    expect(
      (await request(app).post('/api/matches/demo/ask').send({ question: 'Who is batting?' })).status,
    ).toBe(401);

    const legacy = await request(app)
      .post('/api/matches/demo/ask')
      .set('Authorization', 'Bearer fan-a')
      .send({ question: '  Who is batting?  ' });
    expect(legacy.status).toBe(200);
    expect(legacy.headers['cache-control']).toBe('no-store');
    expect(legacy.body).toEqual({ answer: 'legacy:demo:Who is batting?' });
    expect(askService.answerQuestion).toHaveBeenCalledWith('demo', {
      question: '  Who is batting?  ',
    });
  });
});
