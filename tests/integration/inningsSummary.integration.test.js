import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { runSeed } from '../../server/src/db/seed.js';
import { createDeliveryService } from '../../server/src/services/scoring/commitDelivery.js';
import { createInningsSummaryService } from '../../server/src/services/inningsSummary.service.js';
import {
  buildInningsFacts,
  buildTemplateInningsSummary,
  validateInningsSummary,
  InningsSummaryGenerationError,
} from '../../server/src/ai/geminiInningsSummary.service.js';
import { createApp } from '../../server/src/app.js';
import { parseEnv } from '../../server/src/config/env.js';
import path from 'node:path';
import request from 'supertest';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };
const missingStaticDir = path.resolve('tests', '.missing-static-dir');
const testConfig = parseEnv({ NODE_ENV: 'test' });

function wicketBall(batter) {
  return {
    batter,
    bowler: 'Sanjay Iyer',
    batter_runs: 0,
    extra_type: null,
    extra_runs: 0,
    is_wicket: true,
    wicket_type: 'bowled',
  };
}

async function commitAllOut(delivery) {
  const results = [];
  for (let index = 0; index < 10; index += 1) {
    results.push(await delivery.commitDelivery('demo', wicketBall(`Batter ${index + 1}`)));
  }
  return results;
}

describe('G2 AI innings summary (PGlite)', () => {
  let testDb;

  beforeEach(async () => {
    testDb = await createTestDatabase();
    await runMigrations({ pool: testDb.pool, logger: silentLogger });
    await runSeed({ pool: testDb.pool, logger: silentLogger });
  }, 120000);

  afterEach(async () => {
    await testDb?.close();
    testDb = null;
  });

  it('stores and publishes a Gemini summary with exactly 3 grounded highlights on innings end, once', async () => {
    const geminiService = {
      generateInningsSummary: vi.fn(async ({ facts }) => ({
        summary: `${facts.team} were bowled out for ${facts.runs} in ${facts.overs} overs.`,
        highlights: [
          `${facts.top_wicket_taker.name} took ${facts.top_wicket_taker.wickets} wickets.`,
          `No batter scored above ${facts.top_scorer.runs} runs.`,
          `${facts.team} faced ${facts.legal_balls} legal balls.`,
        ],
      })),
    };
    const publish = vi.fn();
    const summaryService = createInningsSummaryService({
      pool: testDb.pool,
      geminiService,
      publish,
      logger: silentLogger,
      maxAttempts: 2,
    });
    const delivery = createDeliveryService({
      pool: testDb.pool,
      logger: silentLogger,
      hooks: {
        onInningsEnd: async (context) => {
          await summaryService.processInningsEnd({
            matchId: context.matchId,
            gameNo: context.ballRow.game_no,
            innings: context.ballRow.innings,
          });
        },
      },
    });

    const results = await commitAllOut(delivery);
    expect(results[8].inningsEnded).toBe(false);
    expect(results[9].inningsEnded).toBe(true);

    await vi.waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
    expect(geminiService.generateInningsSummary).toHaveBeenCalledTimes(1);
    const rows = await testDb.db.query(
      "select * from innings_summaries where match_id = 'demo'",
    );
    expect(rows.rows).toHaveLength(1);
    const stored = rows.rows[0];
    expect(stored).toMatchObject({
      match_id: 'demo',
      game_no: 1,
      innings: 1,
      summary: 'Mumbai Strikers were bowled out for 0 in 1.4 overs.',
      generation_source: 'gemini',
    });
    expect(stored.highlights).toEqual([
      'Sanjay Iyer took 10 wickets.',
      'No batter scored above 0 runs.',
      'Mumbai Strikers faced 10 legal balls.',
    ]);
    expect(publish).toHaveBeenCalledWith('demo', {
      type: 'innings_summary',
      matchId: 'demo',
      game_no: 1,
      innings: 1,
      summary: stored.summary,
      highlights: stored.highlights,
      generation_source: 'gemini',
    });

    const repeat = await summaryService.processInningsEnd({
      matchId: 'demo',
      gameNo: 1,
      innings: 1,
    });
    expect(repeat).toMatchObject({ skipped: true, reason: 'already-exists' });
    expect(geminiService.generateInningsSummary).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledTimes(1);

    const app = createApp({
      config: testConfig,
      logger: silentLogger,
      staticDir: missingStaticDir,
      inningsSummaryService: summaryService,
    });
    const listResponse = await request(app).get('/api/matches/demo/summaries');
    expect(listResponse.status).toBe(200);
    expect(listResponse.headers['cache-control']).toBe('no-store');
    expect(listResponse.body.summaries).toHaveLength(1);
    expect(listResponse.body.summaries[0]).toMatchObject({
      game_no: 1,
      innings: 1,
      summary: stored.summary,
      highlights: stored.highlights,
      generation_source: 'gemini',
    });
    expect((await request(app).get('/api/matches/missing/summaries')).status).toBe(404);
  });

  it('falls back to a deterministic template summary when Gemini fails or returns invalid output', async () => {
    const invalidGemini = {
      generateInningsSummary: vi.fn(async () => ({
        summary: 'Summary text',
        highlights: ['Only one highlight'],
      })),
    };
    const publish = vi.fn();
    const summaryService = createInningsSummaryService({
      pool: testDb.pool,
      geminiService: invalidGemini,
      publish,
      logger: silentLogger,
      maxAttempts: 2,
    });
    const delivery = createDeliveryService({ pool: testDb.pool, logger: silentLogger });
    await commitAllOut(delivery);

    const result = await summaryService.processInningsEnd({
      matchId: 'demo',
      gameNo: 1,
      innings: 1,
    });
    expect(result).toMatchObject({ skipped: false, source: 'template' });
    expect(invalidGemini.generateInningsSummary).toHaveBeenCalledTimes(2);
    expect(result.summary.summary).toBe(
      'Mumbai Strikers finished on 0/10 after 1.4 overs at 0.00 runs per over.',
    );
    expect(result.summary.highlights).toHaveLength(3);
    expect(result.summary.generation_source).toBe('template');
    expect(publish).toHaveBeenCalledWith(
      'demo',
      expect.objectContaining({
        type: 'innings_summary',
        generation_source: 'template',
      }),
    );
  });

  it('builds deterministic facts and validates summary shape and numeric grounding', () => {
    const facts = buildInningsFacts({
      innings: { batting_team: 'Mumbai Strikers', runs: 16, wickets: 1, legal_balls: 7 },
      balls: [
        { batter: 'Rohan Mehta', bowler: 'Sanjay Iyer', batter_runs: 4, is_wicket: false, wicket_type: null },
        { batter: 'Rohan Mehta', bowler: 'Sanjay Iyer', batter_runs: 6, is_wicket: false, wicket_type: null },
        { batter: 'Arjun Rao', bowler: 'Sanjay Iyer', batter_runs: 0, is_wicket: true, wicket_type: 'bowled' },
      ],
    });
    expect(facts).toMatchObject({
      team: 'Mumbai Strikers',
      runs: 16,
      overs: '1.1',
      fours: 1,
      sixes: 1,
      boundaries: 2,
      top_scorer: { name: 'Rohan Mehta', runs: 10 },
      top_wicket_taker: { name: 'Sanjay Iyer', wickets: 1 },
    });
    const template = buildTemplateInningsSummary(facts);
    expect(template.highlights).toHaveLength(3);
    expect(template.summary).toContain('16/1');
    expect(validateInningsSummary(template, facts)).toEqual(template);
    expect(() =>
      validateInningsSummary({ summary: 'Rohan scored 99 runs.', highlights: ['a', 'b', 'c'] }, facts),
    ).toThrow(InningsSummaryGenerationError);
    expect(() =>
      validateInningsSummary({ summary: 'ok', highlights: ['a', 'b'] }, facts),
    ).toThrow(InningsSummaryGenerationError);
  });
});
