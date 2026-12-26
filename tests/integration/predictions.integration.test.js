import { randomUUID } from 'node:crypto';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { runSeed } from '../../server/src/db/seed.js';
import { createDeliveryService } from '../../server/src/services/scoring/commitDelivery.js';
import { createPredictionService } from '../../server/src/services/predictions.service.js';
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

async function addUser(db, label, role = 'fan') {
  const id = randomUUID();
  await db.query('insert into auth.users (id) values ($1)', [id]);
  await db.query(
    'insert into profiles (id, name, email, role) values ($1, $2, $3, $4)',
    [id, `${label} User`, `${label.toLowerCase()}-${id.slice(0, 8)}@example.com`, role],
  );
  return { id, name: `${label} User`, email: `${label.toLowerCase()}@example.com`, role };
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

describe('predictions, settlement and leaderboard (PGlite)', () => {
  let testDb;

  beforeEach(async () => {
    testDb = await setupDatabase();
  }, 120000);

  afterEach(async () => {
    await testDb?.close();
    testDb = null;
  });

  it('resolves server-side targets, accepts valid predictions, blocks duplicates and invalid targets', async () => {
    const fanA = await addUser(testDb.db, 'Asha');
    const fanB = await addUser(testDb.db, 'Bhav');
    const admin = await addUser(testDb.db, 'Admin', 'admin');
    const authService = createFakeAuth({
      'fan-a': fanA,
      'fan-b': fanB,
      admin,
    });
    const predictionService = createPredictionService({
      pool: testDb.pool,
      logger: silentLogger,
    });
    const delivery = createDeliveryService({ pool: testDb.pool, logger: silentLogger });
    const app = createApp({
      config: testConfig,
      logger: silentLogger,
      staticDir: missingStaticDir,
      authService,
      predictionService,
    });

    const initialTargets = await request(app).get('/api/matches/demo/predictions/target');
    expect(initialTargets.status).toBe(200);
    expect(initialTargets.body).toEqual({
      game_no: 1,
      current_innings: 1,
      targets: [
        { innings: 1, over: 1 },
        { innings: 2, over: 1 },
      ],
    });

    expect(
      (await request(app).post('/api/matches/demo/predictions').send({ innings: 1, over: 1, bucket: '6-10' }))
        .status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/matches/demo/predictions')
          .set('Authorization', 'Bearer fan-a')
          .send({ innings: 1, over: 1, bucket: 'bad' })
      ).status,
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/matches/demo/predictions')
          .set('Authorization', 'Bearer fan-a')
          .send({ innings: 2, over: 2, bucket: '6-10' })
      ).status,
    ).toBe(422);
    expect((await request(app).get('/api/matches/missing/predictions/target')).status).toBe(404);

    const created = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', 'Bearer fan-a')
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(created.status).toBe(201);
    expect(created.body.prediction).toMatchObject({
      match_id: 'demo',
      game_no: 1,
      innings: 1,
      over: 1,
      bucket: '6-10',
      status: 'pending',
      points: null,
      actual_runs: null,
    });

    const duplicate = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', 'Bearer fan-a')
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error).toMatch(/already predicted/i);

    const fanBInnings2 = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', 'Bearer fan-b')
      .send({ innings: 2, over: 1, bucket: '11+' });
    expect(fanBInnings2.status).toBe(201);

    const adminPrediction = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', 'Bearer admin')
      .send({ innings: 1, over: 1, bucket: '0-5' });
    expect(adminPrediction.status).toBe(201);

    await delivery.commitDelivery('demo', ball({ batter_runs: 1 }));
    const afterBallTargets = await request(app).get('/api/matches/demo/predictions/target');
    expect(afterBallTargets.body.targets).toEqual([
      { innings: 1, over: 2 },
      { innings: 2, over: 1 },
    ]);

    const lockedOver = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', 'Bearer fan-b')
      .send({ innings: 1, over: 1, bucket: '6-10' });
    expect(lockedOver.status).toBe(422);

    const overTwo = await request(app)
      .post('/api/matches/demo/predictions')
      .set('Authorization', 'Bearer fan-b')
      .send({ innings: 1, over: 2, bucket: '0-5' });
    expect(overTwo.status).toBe(201);

    const history = await request(app)
      .get('/api/matches/demo/predictions/me')
      .set('Authorization', 'Bearer fan-b');
    expect(history.status).toBe(200);
    expect(history.body.predictions).toHaveLength(2);
    expect(history.body.predictions.map((p) => [p.innings, p.over, p.status])).toEqual([
      [1, 2, 'pending'],
      [2, 1, 'pending'],
    ]);
  });

  it('locks a target when its first delivery lands and keeps concurrent duplicate requests single', async () => {
    const fan = await addUser(testDb.db, 'Concurrent');
    const predictionService = createPredictionService({
      pool: testDb.pool,
      logger: silentLogger,
    });
    const delivery = createDeliveryService({ pool: testDb.pool, logger: silentLogger });

    const results = await Promise.allSettled([
      predictionService.createPrediction('demo', fan.id, {
        innings: 1,
        over: 1,
        bucket: '0-5',
      }),
      predictionService.createPrediction('demo', fan.id, {
        innings: 1,
        over: 1,
        bucket: '0-5',
      }),
    ]);
    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter((result) => result.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toMatchObject({ status: 409 });

    await delivery.commitDelivery('demo', ball({ batter_runs: 2 }));
    const locked = await predictionService
      .createPrediction('demo', fan.id, { innings: 1, over: 1, bucket: '6-10' })
      .catch((error) => error);
    expect(locked).toMatchObject({ status: 422 });

    const next = await predictionService.createPrediction('demo', fan.id, {
      innings: 1,
      over: 2,
      bucket: '6-10',
    });
    expect(next).toMatchObject({ innings: 1, over: 2, status: 'pending' });
  });

  it('settles over predictions to 10/3/0, excludes void rows, ranks the leaderboard and broadcasts updates', async () => {
    const exact = await addUser(testDb.db, 'Exact');
    const adjacent = await addUser(testDb.db, 'Adjacent');
    const wrong = await addUser(testDb.db, 'Wrong');
    const voidFan = await addUser(testDb.db, 'Voided');
    const publish = vi.fn();
    const predictionService = createPredictionService({
      pool: testDb.pool,
      publish,
      logger: silentLogger,
    });
    const hooks = {
      onOverComplete: async (context) => {
        if (context.settledPredictions > 0) {
          await predictionService.broadcastLeaderboard(context.matchId);
        }
      },
    };
    const delivery = createDeliveryService({
      pool: testDb.pool,
      publish: vi.fn(),
      hooks,
      logger: silentLogger,
    });

    await predictionService.createPrediction('demo', exact.id, {
      innings: 1,
      over: 1,
      bucket: '0-5',
    });
    await predictionService.createPrediction('demo', adjacent.id, {
      innings: 1,
      over: 1,
      bucket: '6-10',
    });
    await predictionService.createPrediction('demo', wrong.id, {
      innings: 1,
      over: 1,
      bucket: '11+',
    });
    await testDb.db.query(
      `insert into predictions (user_id, match_id, game_no, innings, over, bucket, status)
       values ($1, 'demo', 1, 1, 5, '6-10', 'void')`,
      [voidFan.id],
    );

    const deliveries = [
      ball({ batter_runs: 1 }),
      ball({ batter_runs: 1 }),
      ball({ batter_runs: 1 }),
      ball({ batter_runs: 0 }),
      ball({ batter_runs: 0 }),
      ball({ batter_runs: 0 }),
    ];
    const results = [];
    for (const input of deliveries) {
      results.push(await delivery.commitDelivery('demo', input));
    }
    expect(results[5].overCompleted).toBe(true);
    expect(results[5].settledPredictions).toBe(3);

    await vi.waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
    expect(publish.mock.calls[0][0]).toBe('demo');
    expect(publish.mock.calls[0][1]).toMatchObject({
      type: 'leaderboard',
      matchId: 'demo',
      leaderboard: [
        {
          rank: 1,
          user_id: exact.id,
          name: exact.name,
          points: 10,
          correct_predictions: 1,
          prediction_count: 1,
        },
        {
          rank: 2,
          user_id: adjacent.id,
          name: adjacent.name,
          points: 3,
          correct_predictions: 0,
          prediction_count: 1,
        },
        {
          rank: 3,
          user_id: wrong.id,
          name: wrong.name,
          points: 0,
          correct_predictions: 0,
          prediction_count: 1,
        },
      ],
    });
    expect(publish.mock.calls[0][1].leaderboard).toHaveLength(3);

    const leaderboard = await predictionService.getLeaderboard('demo');
    expect(leaderboard.map((row) => row.user_id)).toEqual([
      exact.id,
      adjacent.id,
      wrong.id,
    ]);

    const history = await predictionService.listMyPredictions('demo', exact.id);
    expect(history[0]).toMatchObject({
      status: 'scored',
      points: 10,
      actual_runs: 3,
      bucket: '0-5',
    });
    const voidHistory = await predictionService.listMyPredictions('demo', voidFan.id);
    expect(voidHistory[0]).toMatchObject({ status: 'void', points: null, actual_runs: null });

    const routeApp = createApp({
      config: testConfig,
      logger: silentLogger,
      staticDir: missingStaticDir,
      predictionService,
    });
    const routeResult = await request(routeApp).get('/api/matches/demo/leaderboard');
    expect(routeResult.status).toBe(200);
    expect(routeResult.body.leaderboard).toEqual(leaderboard);
    expect((await request(routeApp).get('/api/matches/missing/leaderboard')).status).toBe(404);
  });
});
