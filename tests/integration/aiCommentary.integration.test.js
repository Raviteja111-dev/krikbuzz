import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { runSeed } from '../../server/src/db/seed.js';
import { createDeliveryService } from '../../server/src/services/scoring/commitDelivery.js';
import { createCommentaryService } from '../../server/src/services/commentary.service.js';
import { createGeminiCommentaryService } from '../../server/src/ai/geminiCommentary.service.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };

const ball = (overrides = {}) => ({
  batter: 'Rohan Mehta',
  bowler: 'Sanjay Iyer',
  batter_runs: 1,
  extra_type: null,
  extra_runs: 0,
  is_wicket: false,
  wicket_type: null,
  ...overrides,
});

async function commitSixBalls(delivery) {
  const results = [];
  for (let index = 0; index < 6; index += 1) {
    results.push(await delivery.commitDelivery('demo', ball()));
  }
  return results;
}

describe('AI over commentary replacement (PGlite)', () => {
  let testDb;

  beforeEach(async () => {
    testDb = await createTestDatabase();
    await runMigrations({ pool: testDb.pool, logger: silentLogger });
    await runSeed({ pool: testDb.pool, logger: silentLogger });
  }, 30000);

  afterEach(async () => {
    await testDb?.close();
    testDb = null;
  });

  it('runs off the live path on over completion, replaces templates by seq, publishes commentary events and is idempotent', async () => {
    const geminiService = {
      generateOverCommentary: vi.fn(async (deliveries) =>
        Object.fromEntries(deliveries.map((delivery) => [delivery.seq, `AI call ${delivery.seq}`])),
      ),
    };
    const hub = { count: vi.fn(() => 1) };
    const commentaryPublish = vi.fn();
    const ballPublish = vi.fn();
    const commentaryService = createCommentaryService({
      pool: testDb.pool,
      geminiService,
      publish: commentaryPublish,
      hub,
      logger: silentLogger,
      maxAttempts: 2,
    });
    const delivery = createDeliveryService({
      pool: testDb.pool,
      publish: ballPublish,
      logger: silentLogger,
      hooks: {
        onOverComplete: async (context) => {
          await commentaryService.processCompletedOver({
            matchId: context.matchId,
            gameNo: context.ballRow.game_no,
            innings: context.ballRow.innings,
            overNumber: context.ballRow.over_number,
          });
        },
      },
    });

    for (let index = 0; index < 5; index += 1) {
      await delivery.commitDelivery('demo', ball());
    }
    expect(geminiService.generateOverCommentary).not.toHaveBeenCalled();
    const beforeOver = await testDb.db.query(
      "select commentary_source, count(*)::int as count from balls where match_id = 'demo' group by commentary_source",
    );
    expect(beforeOver.rows).toEqual([{ commentary_source: 'template', count: 5 }]);

    await delivery.commitDelivery('demo', ball());

    await vi.waitFor(() => expect(commentaryPublish).toHaveBeenCalledTimes(6));
    expect(geminiService.generateOverCommentary).toHaveBeenCalledTimes(1);
    expect(hub.count).toHaveBeenCalledWith('demo');
    const [deliveries] = geminiService.generateOverCommentary.mock.calls[0];
    expect(deliveries.map((row) => row.seq)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(deliveries.every((row) => row.over_number === 1)).toBe(true);

    const stored = await testDb.db.query(
      "select seq, commentary, commentary_source, total_runs from balls where match_id = 'demo' order by seq",
    );
    expect(stored.rows).toHaveLength(6);
    for (const row of stored.rows) {
      expect(row.commentary).toBe(`AI call ${row.seq}`);
      expect(row.commentary_source).toBe('gemini');
      expect(row.total_runs).toBe(1);
    }

    expect(ballPublish).toHaveBeenCalledTimes(6);
    for (const call of ballPublish.mock.calls) expect(call[1].type).toBe('ball');
    expect(commentaryPublish.mock.calls.map((call) => call[1])).toEqual(
      [1, 2, 3, 4, 5, 6].map((seq) => ({
        type: 'commentary',
        seq,
        text: `AI call ${seq}`,
      })),
    );
    for (const call of commentaryPublish.mock.calls) expect(call[0]).toBe('demo');

    const repeat = await commentaryService.processCompletedOver({
      matchId: 'demo',
      gameNo: 1,
      innings: 1,
      overNumber: 1,
    });
    expect(repeat).toMatchObject({ skipped: true, replaced: 0, reason: 'already-processed' });
    expect(geminiService.generateOverCommentary).toHaveBeenCalledTimes(1);
    expect(commentaryPublish).toHaveBeenCalledTimes(6);
  });

  it('skips Gemini when no sockets are watching and leaves template commentary stored', async () => {
    const geminiService = { generateOverCommentary: vi.fn() };
    const publish = vi.fn();
    const commentaryService = createCommentaryService({
      pool: testDb.pool,
      geminiService,
      publish,
      hub: { count: () => 0 },
      logger: silentLogger,
    });
    const delivery = createDeliveryService({ pool: testDb.pool, logger: silentLogger });
    await commitSixBalls(delivery);

    const result = await commentaryService.processCompletedOver({
      matchId: 'demo',
      gameNo: 1,
      innings: 1,
      overNumber: 1,
    });
    expect(result).toMatchObject({ skipped: true, replaced: 0, reason: 'no-subscribers' });
    expect(geminiService.generateOverCommentary).not.toHaveBeenCalled();
    expect(publish).not.toHaveBeenCalled();
    const rows = await testDb.db.query(
      "select commentary_source from balls where match_id = 'demo'",
    );
    expect(rows.rows.every((row) => row.commentary_source === 'template')).toBe(true);
  });

  it('retries boundedly, keeps templates on failure or invalid output, and future overs still upgrade', async () => {
    const geminiService = {
      generateOverCommentary: vi.fn(async () => {
        throw new Error('Gemini down');
      }),
    };
    const publish = vi.fn();
    const commentaryService = createCommentaryService({
      pool: testDb.pool,
      geminiService,
      publish,
      hub: { count: () => 2 },
      logger: silentLogger,
      maxAttempts: 2,
    });
    const delivery = createDeliveryService({ pool: testDb.pool, logger: silentLogger });
    await commitSixBalls(delivery);

    const failed = await commentaryService.processCompletedOver({
      matchId: 'demo',
      gameNo: 1,
      innings: 1,
      overNumber: 1,
    });
    expect(failed).toMatchObject({ fallback: true, replaced: 0 });
    expect(geminiService.generateOverCommentary).toHaveBeenCalledTimes(2);
    expect(publish).not.toHaveBeenCalled();
    let rows = await testDb.db.query(
      "select commentary_source from balls where match_id = 'demo' order by seq",
    );
    expect(rows.rows.every((row) => row.commentary_source === 'template')).toBe(true);

    geminiService.generateOverCommentary.mockReset();
    geminiService.generateOverCommentary.mockResolvedValue({ 1: 'Only the first delivery' });
    const invalid = await commentaryService.processCompletedOver({
      matchId: 'demo',
      gameNo: 1,
      innings: 1,
      overNumber: 1,
    });
    expect(invalid).toMatchObject({ fallback: true, replaced: 0 });
    expect(geminiService.generateOverCommentary).toHaveBeenCalledTimes(2);
    rows = await testDb.db.query(
      "select commentary_source from balls where match_id = 'demo' order by seq",
    );
    expect(rows.rows.every((row) => row.commentary_source === 'template')).toBe(true);

    for (let index = 0; index < 6; index += 1) {
      await delivery.commitDelivery('demo', ball());
    }
    geminiService.generateOverCommentary.mockReset();
    geminiService.generateOverCommentary.mockImplementation(async (deliveries) =>
      Object.fromEntries(
        deliveries.map((row) => [row.seq, `Second over AI for ${row.seq}`]),
      ),
    );
    const recovered = await commentaryService.processCompletedOver({
      matchId: 'demo',
      gameNo: 1,
      innings: 1,
      overNumber: 2,
    });
    expect(recovered).toMatchObject({ fallback: false, replaced: 6 });
    expect(publish).toHaveBeenCalledTimes(6);
    const secondOver = await testDb.db.query(
      `select seq, commentary, commentary_source from balls
       where match_id = 'demo' and over_number = 2 order by seq`,
    );
    expect(secondOver.rows.every((row) => row.commentary_source === 'gemini')).toBe(true);
    expect(secondOver.rows.every((row) => row.commentary.startsWith('Second over AI'))).toBe(
      true,
    );
  });

  it('wraps the real Gemini client so invalid responses fall back to templates', async () => {
    const fetchImpl = vi.fn(async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: '{"1":"only one"}' }] } }],
      }),
    }));
    const geminiService = createGeminiCommentaryService({
      apiKey: 'fake-key',
      fetchImpl,
      timeoutMs: 1000,
    });
    const publish = vi.fn();
    const commentaryService = createCommentaryService({
      pool: testDb.pool,
      geminiService,
      publish,
      hub: { count: () => 1 },
      logger: silentLogger,
      maxAttempts: 1,
    });
    const delivery = createDeliveryService({ pool: testDb.pool, logger: silentLogger });
    await commitSixBalls(delivery);

    const result = await commentaryService.processCompletedOver({
      matchId: 'demo',
      gameNo: 1,
      innings: 1,
      overNumber: 1,
    });
    expect(result).toMatchObject({ fallback: true, replaced: 0 });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(publish).not.toHaveBeenCalled();
    const rows = await testDb.db.query(
      "select commentary_source from balls where match_id = 'demo'",
    );
    expect(rows.rows.every((row) => row.commentary_source === 'template')).toBe(true);
  });
});
