import { randomUUID } from 'node:crypto';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { runSeed } from '../../server/src/db/seed.js';
import { createMatchesRepository } from '../../server/src/repositories/matches.repository.js';
import {
  MatchNotFoundError,
  NoActiveInningsError,
  createDeliveryService,
} from '../../server/src/services/scoring/commitDelivery.js';
import { createSimulationService } from '../../server/src/services/scoring/generator.js';
import { createSimulator } from '../../server/src/services/simulator.js';
import { createApp } from '../../server/src/app.js';
import { parseEnv } from '../../server/src/config/env.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };
const missingStaticDir = path.resolve('tests', '.missing-static-dir');
const testConfig = parseEnv({ NODE_ENV: 'test' });

const ball = (overrides = {}) => ({
  batter: 'Rohan Mehta',
  bowler: 'Sanjay Iyer',
  batter_runs: 0,
  extra_type: null,
  extra_runs: 0,
  is_wicket: false,
  wicket_type: null,
  ...overrides,
});

async function setupDatabase() {
  const testDb = await createTestDatabase();
  await runMigrations({ pool: testDb.pool, logger: silentLogger });
  await runSeed({ pool: testDb.pool, logger: silentLogger });
  return testDb;
}

async function addFan(db, label = 'Fan') {
  const id = randomUUID();
  await db.query('insert into auth.users (id) values ($1)', [id]);
  await db.query("insert into profiles (id, name, email, role) values ($1, $2, $3, 'fan')", [
    id,
    `${label} User`,
    `${label.toLowerCase()}-${id.slice(0, 8)}@example.com`,
  ]);
  return id;
}

async function addPrediction(db, { userId, innings = 1, over, bucket, gameNo = 1 }) {
  const result = await db.query(
    `insert into predictions (user_id, match_id, game_no, innings, over, bucket)
     values ($1, 'demo', $2, $3, $4, $5) returning *`,
    [userId, gameNo, innings, over, bucket],
  );
  return result.rows[0];
}

const toMillis = (value) => new Date(value).getTime();

describe('scoring engine, simulator primitives and match routes (PGlite)', () => {
  let testDb;

  beforeEach(async () => {
    testDb = await setupDatabase();
  }, 120000);

  afterEach(async () => {
    await testDb?.close();
    testDb = null;
  });

  it('commits every delivery type atomically, publishes post-commit events and serves a complete snapshot', async () => {
    const publish = vi.fn();
    const hooks = {
      onBall: vi.fn(),
      onOverComplete: vi.fn(),
      onInningsEnd: vi.fn(),
      onGameEnd: vi.fn(),
    };
    const repo = createMatchesRepository(testDb.pool);
    const delivery = createDeliveryService({
      pool: testDb.pool,
      publish,
      hooks,
      logger: silentLogger,
    });

    const deliveries = [
      ball({ batter_runs: 1 }),
      ball({ batter_runs: 4 }),
      ball({ extra_type: 'wide', extra_runs: 1 }),
      ball({ extra_type: 'no_ball', extra_runs: 1 }),
      ball({ extra_type: 'bye', extra_runs: 1 }),
      ball({ batter_runs: 6 }),
      ball({ batter_runs: 0 }),
      ball({ batter_runs: 2 }),
      ball({ extra_type: 'leg_bye', extra_runs: 1 }),
      ball({ batter_runs: 1 }),
    ];

    const results = [];
    for (const input of deliveries) {
      results.push(await delivery.commitDelivery('demo', input, { source: 'simulator' }));
    }

    expect(results.map((result) => result.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(results.map((result) => result.ball.over)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 2, 2]);
    expect(results.map((result) => result.ball.ball)).toEqual([1, 2, 3, 3, 3, 4, 5, 6, 1, 2]);
    expect(results[0]).toMatchObject({
      seq: 1,
      overCompleted: false,
      inningsEnded: false,
      gameEnded: false,
      nextGameNo: null,
      source: 'simulator',
    });
    expect(results[7]).toMatchObject({ seq: 8, overCompleted: true, inningsEnded: false });
    expect(results[9].ball).toMatchObject({ over: 2, ball: 2, runs: 1 });

    expect(Object.keys(results[0].ball).sort()).toEqual(
      [
        'type',
        'seq',
        'matchId',
        'game_no',
        'innings',
        'over',
        'ball',
        'batter',
        'bowler',
        'runs',
        'batter_runs',
        'extras',
        'total_runs',
        'wicket',
        'wicket_type',
        'commentary',
        'created_at',
      ].sort(),
    );
    expect(results[0].ball).toMatchObject({
      type: 'ball',
      matchId: 'demo',
      game_no: 1,
      innings: 1,
      runs: 1,
      batter_runs: 1,
      extras: 0,
      total_runs: 1,
      wicket: false,
      wicket_type: null,
    });
    expect(results[0].ball.commentary).toMatch(/single/);

    expect(publish).toHaveBeenCalledTimes(10);
    expect(publish.mock.calls[0][0]).toBe('demo');
    expect(hooks.onBall).toHaveBeenCalledTimes(10);
    expect(hooks.onOverComplete).toHaveBeenCalledTimes(1);
    expect(hooks.onOverComplete.mock.calls[0][0]).toMatchObject({
      seq: 8,
      overCompleted: true,
    });
    expect(hooks.onInningsEnd).not.toHaveBeenCalled();
    expect(hooks.onGameEnd).not.toHaveBeenCalled();

    const snapshot = await repo.getSnapshot('demo');
    expect(snapshot).toMatchObject({
      id: 'demo',
      name: 'Demo Match — Mumbai Strikers vs Chennai Chargers',
      team1: 'Mumbai Strikers',
      team2: 'Chennai Chargers',
      game_no: 1,
      current_game_no: 1,
      current_innings: 1,
      status: 'live',
      batting_team: 'Mumbai Strikers',
      bowling_team: 'Chennai Chargers',
      last_seq: 10,
    });
    expect(snapshot.scorecard).toMatchObject({
      runs: 18,
      wickets: 0,
      legal_balls: 8,
      overs: '1.2',
      run_rate: 13.5,
    });
    expect(snapshot.batters).toEqual(snapshot.scorecard.batters);
    expect(snapshot.bowlers).toEqual(snapshot.scorecard.bowlers);
    expect(snapshot.batters[0]).toMatchObject({
      name: 'Rohan Mehta',
      runs: 14,
      balls: 9,
      fours: 1,
      sixes: 1,
      strike_rate: 155.56,
      is_out: false,
    });
    expect(snapshot.bowlers[0]).toMatchObject({
      name: 'Sanjay Iyer',
      balls: 8,
      runs: 16,
      wickets: 0,
      economy: 12,
      overs: '1.2',
    });
    expect(snapshot.recent_balls).toHaveLength(10);
    expect(snapshot.recent_balls.map((item) => item.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(snapshot.recent_balls[2]).toMatchObject({
      seq: 3,
      match_id: 'demo',
      game_no: 1,
      innings: 1,
      over: 1,
      ball: 3,
      batter_runs: 0,
      extra_type: 'wide',
      extra_runs: 1,
      runs: 1,
      total_runs: 1,
      is_wicket: false,
    });

    expect((await repo.listSnapshots()).map((item) => item.id)).toEqual([
      'demo',
      'live-2',
      'upcoming-1',
      'completed-1',
    ]);
    expect(await repo.listBallsSince('demo', 8)).toHaveLength(2);
    expect((await repo.listBallsSince('demo', 8)).map((item) => item.seq)).toEqual([9, 10]);
    expect(await repo.listBallsSince('demo', 10)).toEqual([]);
    expect(await repo.listBallsSince('missing', 0)).toBeNull();

    const matchRow = (await testDb.db.query("select last_seq from matches where id = 'demo'")).rows[0];
    expect(matchRow.last_seq).toBe(10);
    const inningsRow = (
      await testDb.db.query("select * from innings where match_id = 'demo' and innings_number = 1")
    ).rows[0];
    expect(inningsRow).toMatchObject({ runs: 18, wickets: 0, legal_balls: 8, status: 'in_progress' });
  });

  it('settles predictions exactly once when an over completes, including extras', async () => {
    const repo = createMatchesRepository(testDb.pool);
    const delivery = createDeliveryService({ pool: testDb.pool, logger: silentLogger });

    const users = [];
    for (const label of ['A', 'B', 'C']) users.push(await addFan(testDb.db, label));
    const predictions = [
      await addPrediction(testDb.db, { userId: users[0], over: 1, bucket: '0-5' }),
      await addPrediction(testDb.db, { userId: users[1], over: 1, bucket: '6-10' }),
      await addPrediction(testDb.db, { userId: users[2], over: 1, bucket: '11+' }),
    ];
    const over2Prediction = await addPrediction(testDb.db, {
      userId: users[0],
      over: 2,
      bucket: '0-5',
    });
    expect(predictions).toHaveLength(3);

    const inputs = [
      ball({ extra_type: 'wide', extra_runs: 1 }),
      ball(),
      ball(),
      ball(),
      ball(),
      ball(),
      ball({ batter_runs: 6 }),
    ];

    const results = [];
    for (const input of inputs) results.push(await delivery.commitDelivery('demo', input));

    expect(results.at(-1)).toMatchObject({ overCompleted: true, settledPredictions: 3 });
    const rows = (
      await testDb.db.query('select * from predictions order by bucket')
    ).rows;
    const byBucket = Object.fromEntries(rows.map((row) => [row.bucket, row]));
    expect(byBucket['0-5']).toMatchObject({ status: 'scored', points: 3, actual_runs: 7 });
    expect(byBucket['6-10']).toMatchObject({ status: 'scored', points: 10, actual_runs: 7 });
    expect(byBucket['11+']).toMatchObject({ status: 'scored', points: 3, actual_runs: 7 });
    expect(byBucket['0-5'].scored_at).toBeTruthy();

    const scoredAtBefore = {
      '0-5': toMillis(byBucket['0-5'].scored_at),
      '6-10': toMillis(byBucket['6-10'].scored_at),
      '11+': toMillis(byBucket['11+'].scored_at),
    };
    const over2Before = (
      await testDb.db.query('select * from predictions where over = 2')
    ).rows[0];
    expect(over2Before).toMatchObject({ status: 'pending', points: null, actual_runs: null });

    for (let index = 0; index < 6; index += 1) {
      await delivery.commitDelivery('demo', ball());
    }

    const secondOverRows = (await testDb.db.query('select * from predictions order by bucket')).rows;
    for (const row of secondOverRows.filter((item) => item.over === 1)) {
      expect(row.status).toBe('scored');
      expect(toMillis(row.scored_at)).toBe(scoredAtBefore[row.bucket]);
    }
    const over2After = secondOverRows.find((item) => item.over === 2);
    expect(over2After).toMatchObject({ status: 'scored', points: 10, actual_runs: 0 });

    const snapshot = await repo.getSnapshot('demo');
    expect(snapshot.scorecard).toMatchObject({ runs: 7, legal_balls: 12, overs: '2.0' });
  });

  it('ends the innings on 10 wickets, swaps teams for innings 2 and voids unbowlable predictions', async () => {
    const publish = vi.fn();
    const hooks = { onInningsEnd: vi.fn(), onGameEnd: vi.fn() };
    const delivery = createDeliveryService({
      pool: testDb.pool,
      publish,
      hooks,
      logger: silentLogger,
    });
    const userA = await addFan(testDb.db, 'A');
    const userB = await addFan(testDb.db, 'B');
    const innings1Prediction = await addPrediction(testDb.db, {
      userId: userA,
      innings: 1,
      over: 2,
      bucket: '6-10',
    });
    const innings2Prediction = await addPrediction(testDb.db, {
      userId: userB,
      innings: 2,
      over: 1,
      bucket: '0-5',
    });

    let lastResult;
    for (let index = 0; index < 10; index += 1) {
      lastResult = await delivery.commitDelivery(
        'demo',
        ball({ is_wicket: true, wicket_type: 'bowled' }),
      );
    }

    expect(lastResult).toMatchObject({
      seq: 10,
      overCompleted: false,
      inningsEnded: true,
      gameEnded: false,
      nextGameNo: null,
      nextInnings: {
        game_no: 1,
        innings: 2,
        batting_team: 'Chennai Chargers',
        bowling_team: 'Mumbai Strikers',
      },
    });
    expect(hooks.onInningsEnd).toHaveBeenCalledTimes(1);
    expect(hooks.onGameEnd).not.toHaveBeenCalled();
    expect(publish).toHaveBeenCalledTimes(10);

    const inningsRows = (
      await testDb.db.query('select * from innings where match_id = $1 order by innings_number', [
        'demo',
      ])
    ).rows;
    expect(inningsRows).toHaveLength(2);
    expect(inningsRows[0]).toMatchObject({
      innings_number: 1,
      status: 'completed',
      wickets: 10,
      legal_balls: 10,
      runs: 0,
    });
    expect(inningsRows[0].completed_at).toBeTruthy();
    expect(inningsRows[1]).toMatchObject({
      innings_number: 2,
      status: 'in_progress',
      batting_team: 'Chennai Chargers',
      bowling_team: 'Mumbai Strikers',
      runs: 0,
      wickets: 0,
      legal_balls: 0,
    });

    const predictionRows = (await testDb.db.query('select * from predictions')).rows;
    const first = predictionRows.find((row) => row.id === innings1Prediction.id);
    const second = predictionRows.find((row) => row.id === innings2Prediction.id);
    expect(first).toMatchObject({ status: 'void', points: null, actual_runs: null });
    expect(first.scored_at).toBeTruthy();
    expect(second).toMatchObject({ status: 'pending', points: null, actual_runs: null });

    const snapshot = await createMatchesRepository(testDb.pool).getSnapshot('demo');
    expect(snapshot).toMatchObject({
      current_innings: 2,
      batting_team: 'Chennai Chargers',
      bowling_team: 'Mumbai Strikers',
      last_seq: 10,
    });
    expect(snapshot.scorecard.runs).toBe(0);
    expect(snapshot.recent_balls).toEqual([]);
  });

  it('caps an innings at 120 legal balls (20 overs) and rejects any over 21', async () => {
    const delivery = createDeliveryService({ pool: testDb.pool, logger: silentLogger });
    await testDb.db.query(
      "update innings set runs = 150, legal_balls = 114 where match_id = 'demo' and innings_number = 1",
    );
    const user = await addFan(testDb.db, 'Over20');
    await addPrediction(testDb.db, { userId: user, innings: 1, over: 20, bucket: '0-5' });

    let lastResult;
    for (let index = 0; index < 6; index += 1) {
      lastResult = await delivery.commitDelivery('demo', ball());
    }

    expect(lastResult).toMatchObject({
      seq: 6,
      overCompleted: true,
      inningsEnded: true,
      nextInnings: { innings: 2, batting_team: 'Chennai Chargers' },
    });
    expect(lastResult.ball).toMatchObject({ over: 20, ball: 6, runs: 0 });

    const prediction = (await testDb.db.query('select * from predictions')).rows[0];
    expect(prediction).toMatchObject({ status: 'scored', points: 10, actual_runs: 0 });

    const over20Balls = (
      await testDb.db.query("select * from balls where match_id = 'demo' order by seq")
    ).rows;
    expect(over20Balls).toHaveLength(6);
    expect(over20Balls.every((row) => row.over_number === 20)).toBe(true);

    const firstInnings = (
      await testDb.db.query(
        "select * from innings where match_id = 'demo' and innings_number = 1",
      )
    ).rows[0];
    expect(firstInnings).toMatchObject({ status: 'completed', legal_balls: 120 });

    await testDb.db.query(
      "update innings set legal_balls = 120, status = 'in_progress', completed_at = null where match_id = 'demo' and innings_number = 2",
    );
    const secondInnings = (
      await testDb.db.query(
        "select * from innings where match_id = 'demo' and innings_number = 2",
      )
    ).rows[0];
    await expect(delivery.commitDelivery('demo', ball())).rejects.toBeInstanceOf(
      NoActiveInningsError,
    );
    const matchRow = (await testDb.db.query("select last_seq from matches where id = 'demo'")).rows[0];
    expect(matchRow.last_seq).toBe(6);
    const persistedSecond = (
      await testDb.db.query('select * from innings where id = $1', [secondInnings.id])
    ).rows[0];
    expect(persistedSecond).toMatchObject({ legal_balls: 120, status: 'in_progress' });
  });

  it('completes the game when the chase reaches the target and starts the next game with monotonic seq', async () => {
    const publish = vi.fn();
    const hooks = { onInningsEnd: vi.fn(), onGameEnd: vi.fn() };
    const delivery = createDeliveryService({
      pool: testDb.pool,
      publish,
      hooks,
      logger: silentLogger,
    });
    await testDb.db.query(
      "update innings set runs = 150, legal_balls = 120, status = 'completed', completed_at = now() where match_id = 'demo' and innings_number = 1",
    );
    await testDb.db.query(
      `insert into innings (match_id, game_no, innings_number, batting_team, bowling_team, runs, legal_balls)
       values ('demo', 1, 2, 'Chennai Chargers', 'Mumbai Strikers', 146, 114)`,
    );
    const user = await addFan(testDb.db, 'Chase');
    const pendingSecond = await addPrediction(testDb.db, {
      userId: user,
      innings: 2,
      over: 20,
      bucket: '11+',
    });

    const winningBall = await delivery.commitDelivery(
      'demo',
      ball({ batter: 'Sanjay Iyer', bowler: 'Dev Patel', batter_runs: 6 }),
    );

    expect(winningBall).toMatchObject({
      seq: 1,
      overCompleted: false,
      inningsEnded: true,
      gameEnded: true,
      nextGameNo: 2,
      nextInnings: {
        game_no: 2,
        innings: 1,
        batting_team: 'Mumbai Strikers',
        bowling_team: 'Chennai Chargers',
      },
    });
    expect(hooks.onInningsEnd).toHaveBeenCalledTimes(1);
    expect(hooks.onGameEnd).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledTimes(1);

    const games = (
      await testDb.db.query('select * from match_games where match_id = $1 order by game_no', [
        'demo',
      ])
    ).rows;
    expect(games).toHaveLength(2);
    expect(games[0]).toMatchObject({ game_no: 1, status: 'completed' });
    expect(games[0].completed_at).toBeTruthy();
    expect(games[1]).toMatchObject({ game_no: 2, status: 'in_progress' });

    const secondInnings = (
      await testDb.db.query(
        'select * from innings where match_id = $1 and game_no = 1 and innings_number = 2',
        ['demo'],
      )
    ).rows[0];
    expect(secondInnings).toMatchObject({ runs: 152, legal_balls: 115, status: 'completed' });

    const nextInnings = (
      await testDb.db.query(
        'select * from innings where match_id = $1 and game_no = 2 and innings_number = 1',
        ['demo'],
      )
    ).rows[0];
    expect(nextInnings).toMatchObject({
      status: 'in_progress',
      batting_team: 'Mumbai Strikers',
      bowling_team: 'Chennai Chargers',
      runs: 0,
      wickets: 0,
      legal_balls: 0,
    });

    const voided = (
      await testDb.db.query('select * from predictions where id = $1', [pendingSecond.id])
    ).rows[0];
    expect(voided).toMatchObject({ status: 'void', points: null, actual_runs: null });

    const matchRow = (await testDb.db.query("select * from matches where id = 'demo'")).rows[0];
    expect(matchRow).toMatchObject({ current_game_no: 2, last_seq: 1, current_status: 'live' });

    const nextBall = await delivery.commitDelivery(
      'demo',
      ball({ batter: 'Rohan Mehta', bowler: 'Sanjay Iyer', batter_runs: 1 }),
    );
    expect(nextBall).toMatchObject({
      seq: 2,
      ball: { game_no: 2, innings: 1, over: 1, ball: 1, runs: 1 },
    });

    const snapshot = await createMatchesRepository(testDb.pool).getSnapshot('demo');
    expect(snapshot).toMatchObject({
      game_no: 2,
      current_game_no: 2,
      current_innings: 1,
      last_seq: 2,
      batting_team: 'Mumbai Strikers',
    });
    expect(snapshot.scorecard).toMatchObject({ runs: 1, legal_balls: 1, overs: '0.1' });
  });

  it('rolls back on a mid-transaction failure without advancing last_seq, balls or publishing', async () => {
    const publish = vi.fn();
    const working = createDeliveryService({
      pool: testDb.pool,
      publish,
      logger: silentLogger,
    });
    await working.commitDelivery('demo', ball({ batter_runs: 1 }));
    publish.mockClear();

    let failNextInsert = true;
    const failingPool = {
      query: (text, params) => testDb.pool.query(text, params),
      connect: async () => {
        const client = await testDb.pool.connect();
        return {
          query: async (text, params) => {
            if (failNextInsert && /insert into balls/i.test(text)) {
              failNextInsert = false;
              throw new Error('simulated insert failure');
            }
            return client.query(text, params);
          },
          exec: (sql) => client.exec(sql),
          release: () => client.release(),
        };
      },
    };
    const failing = createDeliveryService({
      pool: failingPool,
      publish,
      logger: silentLogger,
    });

    await expect(failing.commitDelivery('demo', ball({ batter_runs: 4 }))).rejects.toThrow(
      'simulated insert failure',
    );
    expect(publish).not.toHaveBeenCalled();

    const matchRow = (await testDb.db.query("select last_seq from matches where id = 'demo'")).rows[0];
    expect(matchRow.last_seq).toBe(1);
    expect(
      (await testDb.db.query("select * from balls where match_id = 'demo'")).rows,
    ).toHaveLength(1);
    const inningsRow = (
      await testDb.db.query("select * from innings where match_id = 'demo' and innings_number = 1")
    ).rows[0];
    expect(inningsRow).toMatchObject({ runs: 1, legal_balls: 1, wickets: 0 });

    publish.mockClear();
    const next = await working.commitDelivery('demo', ball({ batter_runs: 4 }));
    expect(next.seq).toBe(2);
    expect(publish).toHaveBeenCalledTimes(1);
    expect(
      (await testDb.db.query("select * from balls where match_id = 'demo'")).rows,
    ).toHaveLength(2);
  });

  it('serialises concurrent delivery commits with unique monotonic sequence numbers', async () => {
    const publish = vi.fn();
    const delivery = createDeliveryService({
      pool: testDb.pool,
      publish,
      logger: silentLogger,
    });

    const results = await Promise.all(
      Array.from({ length: 6 }, () => delivery.commitDelivery('demo', ball({ batter_runs: 1 }))),
    );

    const seqs = results.map((result) => result.seq).sort((a, b) => a - b);
    expect(seqs).toEqual([1, 2, 3, 4, 5, 6]);
    expect(new Set(seqs).size).toBe(6);
    expect(results.filter((result) => result.overCompleted)).toHaveLength(1);
    expect(publish).toHaveBeenCalledTimes(6);

    const balls = (
      await testDb.db.query("select seq from balls where match_id = 'demo' order by seq")
    ).rows;
    expect(balls.map((row) => row.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    const matchRow = (await testDb.db.query("select last_seq from matches where id = 'demo'")).rows[0];
    expect(matchRow.last_seq).toBe(6);
    const inningsRow = (
      await testDb.db.query("select * from innings where match_id = 'demo' and innings_number = 1")
    ).rows[0];
    expect(inningsRow).toMatchObject({ runs: 6, legal_balls: 6 });
  });

  it('generates valid squad-based deliveries and continues sequence numbers after a restart', async () => {
    const publish = vi.fn();
    const repo = createMatchesRepository(testDb.pool);
    const delivery = createDeliveryService({
      pool: testDb.pool,
      publish,
      logger: silentLogger,
    });
    const rng = () => 0.5;
    const simulation = createSimulationService({
      matchesRepository: repo,
      deliveryService: delivery,
      rng,
    });

    const first = await simulation.simulateOnce('demo', { source: 'admin' });
    expect(first.seq).toBe(1);
    expect(first.source).toBe('admin');
    expect(first.ball).toMatchObject({
      type: 'ball',
      seq: 1,
      matchId: 'demo',
      game_no: 1,
      innings: 1,
      over: 1,
      ball: 1,
      runs: 1,
      batter_runs: 1,
      wicket: false,
    });
    expect(first.ball.batter).toBe('Rohan Mehta');
    expect(first.ball.bowler).toBeTruthy();
    expect(first.ball.commentary.length).toBeGreaterThan(0);
    expect(publish).toHaveBeenCalledTimes(1);

    const restartedRepo = createMatchesRepository(testDb.pool);
    const restartedDelivery = createDeliveryService({
      pool: testDb.pool,
      logger: silentLogger,
    });
    const restartedSimulation = createSimulationService({
      matchesRepository: restartedRepo,
      deliveryService: restartedDelivery,
      rng,
    });
    const second = await restartedSimulation.simulateOnce('demo', { source: 'simulator' });
    expect(second.seq).toBe(2);
    expect(second.source).toBe('simulator');

    const state = await restartedRepo.getActiveState('demo');
    expect(state.innings).toMatchObject({ runs: 2, legal_balls: 2, wickets: 0 });
    expect(await restartedRepo.getActiveState('missing')).toBeNull();
    await expect(simulation.simulateOnce('missing')).rejects.toBeInstanceOf(MatchNotFoundError);

    await testDb.db.query("update match_games set status = 'completed' where match_id = 'demo'");
    await expect(simulation.simulateOnce('demo')).rejects.toBeInstanceOf(NoActiveInningsError);
  });

  it('runs the real simulator loop against PGlite, persists sequence across restarts and never duplicates balls', async () => {
    const repo = createMatchesRepository(testDb.pool);
    const delivery = createDeliveryService({ pool: testDb.pool, logger: silentLogger });
    const simulation = createSimulationService({
      matchesRepository: repo,
      deliveryService: delivery,
      rng: () => 0.5,
    });
    const makeLock = () => ({
      ping: async () => true,
      release: async () => {},
    });
    const waitForSeq = async (target, timeoutMs = 5000) => {
      const startedAt = Date.now();
      while (Date.now() - startedAt < timeoutMs) {
        const row = (await testDb.db.query("select last_seq from matches where id = 'demo'")).rows[0];
        if (row.last_seq >= target) return row.last_seq;
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      throw new Error(`Timed out waiting for seq ${target}`);
    };

    const first = createSimulator({
      intervalMs: 25,
      simulateOnce: simulation.simulateOnce,
      acquireLock: async () => makeLock(),
      logger: silentLogger,
    });
    first.start();
    const seqBeforeRestart = await waitForSeq(3);
    await first.stop();

    const rowsBeforeRestart = (
      await testDb.db.query("select seq from balls where match_id = 'demo' order by seq")
    ).rows;
    expect(rowsBeforeRestart.map((row) => row.seq)).toEqual(
      Array.from({ length: seqBeforeRestart }, (_, index) => index + 1),
    );

    const restarted = createSimulator({
      intervalMs: 25,
      simulateOnce: simulation.simulateOnce,
      acquireLock: async () => makeLock(),
      logger: silentLogger,
    });
    restarted.start();
    const seqAfterRestart = await waitForSeq(seqBeforeRestart + 2);
    await restarted.stop();

    const allRows = (
      await testDb.db.query("select seq from balls where match_id = 'demo' order by seq")
    ).rows;
    expect(allRows.map((row) => row.seq)).toEqual(
      Array.from({ length: seqAfterRestart }, (_, index) => index + 1),
    );
    expect(new Set(allRows.map((row) => row.seq)).size).toBe(allRows.length);
    const matchRow = (await testDb.db.query("select last_seq from matches where id = 'demo'")).rows[0];
    expect(matchRow.last_seq).toBe(seqAfterRestart);
    const inningsRow = (
      await testDb.db.query("select * from innings where match_id = 'demo' and innings_number = 1")
    ).rows[0];
    expect(inningsRow).toMatchObject({ runs: seqAfterRestart, legal_balls: seqAfterRestart });
  });

  it('serves snapshot/balls routes and enforces admin-only simulation end to end', async () => {
    const admin = { id: randomUUID(), name: 'Site Admin', email: 'admin@example.com', role: 'admin' };
    const fan = { id: randomUUID(), name: 'Asha Fan', email: 'asha@example.com', role: 'fan' };
    const authService = {
      signup: vi.fn(),
      login: vi.fn(),
      getUserFromToken: vi.fn(async (token) => {
        if (token === 'admin-token') return admin;
        if (token === 'fan-token') return fan;
        const error = new Error('Invalid or expired token.');
        error.status = 401;
        error.name = 'AuthError';
        throw error;
      }),
    };
    const repo = createMatchesRepository(testDb.pool);
    const publish = vi.fn();
    const delivery = createDeliveryService({
      pool: testDb.pool,
      publish,
      logger: silentLogger,
    });
    const simulation = createSimulationService({
      matchesRepository: repo,
      deliveryService: delivery,
      rng: () => 0.5,
    });
    const app = createApp({
      config: testConfig,
      logger: silentLogger,
      staticDir: missingStaticDir,
      authService,
      matchesService: repo,
      simulationService: simulation,
    });

    const emptySnapshot = await request(app).get('/api/matches');
    expect(emptySnapshot.status).toBe(200);
    expect(emptySnapshot.headers['cache-control']).toBe('no-store');
    expect(emptySnapshot.body.matches).toHaveLength(4);
    expect(emptySnapshot.body.matches[0]).toMatchObject({
      id: 'demo',
      current_game_no: 1,
      current_innings: 1,
      last_seq: 0,
      recent_balls: [],
      scorecard: { runs: 0, wickets: 0, legal_balls: 0, overs: '0.0', run_rate: 0 },
    });

    const emptyBalls = await request(app).get('/api/matches/demo/balls');
    expect(emptyBalls.status).toBe(200);
    expect(emptyBalls.body).toEqual({ balls: [] });

    expect((await request(app).get('/api/matches/demo/balls?since=-1')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/balls?since=abc')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/balls?since=1.5')).status).toBe(400);
    expect((await request(app).get('/api/matches/missing/balls')).status).toBe(404);

    const anonymous = await request(app).post('/api/matches/demo/simulate').send({});
    expect(anonymous.status).toBe(401);

    const fanAttempt = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', 'Bearer fan-token')
      .send({});
    expect(fanAttempt.status).toBe(403);
    expect(publish).not.toHaveBeenCalled();

    const hinted = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', 'Bearer admin-token')
      .send({ batter_runs: 6, is_wicket: false });
    expect(hinted.status).toBe(400);
    expect(hinted.body.error).toMatch(/must be empty/i);
    expect(publish).not.toHaveBeenCalled();

    const adminAttempt = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', 'Bearer admin-token')
      .send({});
    expect(adminAttempt.status).toBe(201);
    expect(adminAttempt.body.seq).toBe(1);
    expect(adminAttempt.body.ball).toMatchObject({
      type: 'ball',
      seq: 1,
      matchId: 'demo',
      runs: 1,
      wicket: false,
    });
    expect(publish).toHaveBeenCalledTimes(1);
    expect((await repo.getSnapshot('demo')).last_seq).toBe(1);

    const unknown = await request(app)
      .post('/api/matches/missing/simulate')
      .set('Authorization', 'Bearer admin-token')
      .send({});
    expect(unknown.status).toBe(404);

    await testDb.db.query("update match_games set status = 'completed' where match_id = 'demo'");
    const inactive = await request(app)
      .post('/api/matches/demo/simulate')
      .set('Authorization', 'Bearer admin-token')
      .send();
    expect(inactive.status).toBe(409);

    const snapshotAfter = await request(app).get('/api/matches');
    expect(snapshotAfter.body.matches[0]).toMatchObject({
      last_seq: 1,
      scorecard: { runs: 1, legal_balls: 1, overs: '0.1' },
    });
    const ballsAfter = await request(app).get('/api/matches/demo/balls?since=0');
    expect(ballsAfter.body.balls).toHaveLength(1);
    expect(ballsAfter.body.balls[0]).toMatchObject({ seq: 1, over: 1, ball: 1, runs: 1 });
    expect((await request(app).get('/api/matches/demo/balls?since=1')).body.balls).toEqual([]);
  });
});
