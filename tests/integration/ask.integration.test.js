import { randomUUID } from 'node:crypto';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { runSeed } from '../../server/src/db/seed.js';
import { createDeliveryService } from '../../server/src/services/scoring/commitDelivery.js';
import { createAskService, ASK_REFUSAL } from '../../server/src/services/ask.service.js';
import { createGeminiAskService } from '../../server/src/ai/geminiAsk.service.js';
import { createApp } from '../../server/src/app.js';
import { parseEnv } from '../../server/src/config/env.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };
const missingStaticDir = path.resolve('tests', '.missing-static-dir');
const testConfig = parseEnv({ NODE_ENV: 'test' });

const ball = (batter, overrides = {}) => ({
  batter,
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

async function seedMatchData(delivery) {
  const deliveries = [
    ball('Rohan Mehta', { batter_runs: 4 }),
    ball('Rohan Mehta', { batter_runs: 6 }),
    ball('Rohan Mehta', { batter_runs: 1 }),
    ball('Arjun Rao', { batter_runs: 2 }),
    ball('Arjun Rao', { is_wicket: true, wicket_type: 'bowled' }),
    ball('Rohan Mehta', { batter_runs: 1 }),
    ball('Rohan Mehta', { batter_runs: 2, bowler: 'Vikram Singh' }),
  ];
  for (const input of deliveries) {
    await delivery.commitDelivery('demo', input);
  }
}

describe('Ask the Match grounded pipeline (PGlite)', () => {
  let testDb;

  beforeEach(async () => {
    testDb = await setupDatabase();
  }, 120000);

  afterEach(async () => {
    await testDb?.close();
    testDb = null;
  });

  async function setupApp({ phraseAnswer, useRealGemini = false } = {}) {
    const fan = await addUser(testDb.db, 'Asha');
    const authService = createFakeAuth({ 'fan-token': fan });
    const askAiService = useRealGemini
      ? createGeminiAskService({
          apiKey: 'fake-gemini',
          fetchImpl: async () => ({
            ok: true,
            status: 200,
            json: async () => ({
              candidates: [
                {
                  content: {
                    parts: [{ text: 'Rohan Mehta has 99 runs and is the top scorer.' }],
                  },
                },
              ],
            }),
          }),
        })
      : { phraseAnswer: phraseAnswer ?? vi.fn(async (question, facts, { fallbackAnswer }) => fallbackAnswer) };
    const askService = createAskService({
      pool: testDb.pool,
      askAiService,
      logger: silentLogger,
    });
    const app = createApp({
      config: testConfig,
      logger: silentLogger,
      staticDir: missingStaticDir,
      authService,
      askService,
    });
    return { app, fan, askAiService };
  }

  it('refuses before any ball, then answers whitelisted intents from exact PostgreSQL facts', async () => {
    const { app, askAiService } = await setupApp();

    expect((await request(app).post('/api/matches/demo/ask').send({ question: 'Score?' })).status).toBe(
      401,
    );
    expect(
      (
        await request(app)
          .post('/api/matches/missing/ask')
          .set('Authorization', 'Bearer fan-token')
          .send({ question: 'What is the score?' })
      ).status,
    ).toBe(404);
    for (const body of [{}, { question: '   ' }, { question: 'x'.repeat(301) }, { question: 7 }]) {
      expect(
        (
          await request(app)
            .post('/api/matches/demo/ask')
            .set('Authorization', 'Bearer fan-token')
            .send(body)
        ).status,
      ).toBe(400);
    }

    const empty = await request(app)
      .post('/api/matches/demo/ask')
      .set('Authorization', 'Bearer fan-token')
      .send({ question: 'What is the current score?' });
    expect(empty.status).toBe(200);
    expect(empty.body).toEqual({ answer: ASK_REFUSAL });
    expect(askAiService.phraseAnswer).not.toHaveBeenCalled();

    const delivery = createDeliveryService({ pool: testDb.pool, logger: silentLogger });
    await seedMatchData(delivery);

    const cases = [
      ['Who is the top scorer?', 'Rohan Mehta is currently the top scorer with 14 runs.', 'top_scorer'],
      ['Who is the top wicket-taker?', 'Sanjay Iyer is the top wicket-taker with 1 wicket.', 'top_wicket_taker'],
      ['How many wickets have fallen?', 'Mumbai Strikers have lost 1 wicket.', 'wickets_fallen'],
      ['What is the current run rate?', 'Mumbai Strikers are scoring at 13.71 runs per over.', 'run_rate'],
      ['How many runs in the last over?', 'The last completed over (over 1) went for 14 runs.', 'last_over_runs'],
      ['How many overs have been completed?', 'Mumbai Strikers have completed 1 over.', 'overs_completed'],
      ['What is the current score?', 'Mumbai Strikers are 16/1 after 1.1 overs.', 'current_score'],
      ['How many boundaries have been hit?', 'Mumbai Strikers have hit 1 four and 1 six (2 boundaries).', 'boundary_count'],
    ];
    for (const [question, expected, intent] of cases) {
      const response = await request(app)
        .post('/api/matches/demo/ask')
        .set('Authorization', 'Bearer fan-token')
        .send({ question });
      expect(response.status).toBe(200);
      expect(response.headers['cache-control']).toBe('no-store');
      expect(response.body).toEqual({ answer: expected });
    }
    expect(askAiService.phraseAnswer).toHaveBeenCalledTimes(cases.length);
    const topScorerCall = askAiService.phraseAnswer.mock.calls.find(
      ([, facts]) => facts.intent === 'top_scorer',
    );
    expect(topScorerCall[1]).toEqual({ intent: 'top_scorer', player: 'Rohan Mehta', runs: 14 });

    for (const question of ['Who will win the match?', 'Tell me a joke', 'What is the weather?']) {
      const response = await request(app)
        .post('/api/matches/demo/ask')
        .set('Authorization', 'Bearer fan-token')
        .send({ question });
      expect(response.status).toBe(200);
      expect(response.body).toEqual({ answer: ASK_REFUSAL });
    }
  });

  it('falls back to deterministic phrasing when Gemini fails or invents numbers', async () => {
    const delivery = createDeliveryService({ pool: testDb.pool, logger: silentLogger });
    await seedMatchData(delivery);

    const failing = await setupApp({
      phraseAnswer: vi.fn(async () => {
        throw new Error('Gemini timeout');
      }),
    });
    const failedResponse = await request(failing.app)
      .post('/api/matches/demo/ask')
      .set('Authorization', 'Bearer fan-token')
      .send({ question: 'Who is the top scorer?' });
    expect(failedResponse.status).toBe(200);
    expect(failedResponse.body.answer).toBe(
      'Rohan Mehta is currently the top scorer with 14 runs.',
    );

    const ungrounded = await setupApp({ useRealGemini: true });
    const groundedResponse = await request(ungrounded.app)
      .post('/api/matches/demo/ask')
      .set('Authorization', 'Bearer fan-token')
      .send({ question: 'Who is the top scorer?' });
    expect(groundedResponse.status).toBe(200);
    expect(groundedResponse.body.answer).toBe(
      'Rohan Mehta is currently the top scorer with 14 runs.',
    );
  });

  it('enforces the per-user AI quota with 429', async () => {
    const { app } = await setupApp();

    for (let index = 0; index < 20; index += 1) {
      const response = await request(app)
        .post('/api/matches/demo/ask')
        .set('Authorization', 'Bearer fan-token')
        .send({ question: 'What is the current score?' });
      expect(response.status).toBe(200);
    }
    const overQuota = await request(app)
      .post('/api/matches/demo/ask')
      .set('Authorization', 'Bearer fan-token')
      .send({ question: 'What is the current score?' });
    expect(overQuota.status).toBe(429);
    expect(overQuota.headers['retry-after']).toBeTruthy();
    expect(overQuota.body.error).toMatch(/quota/i);
  });
});
