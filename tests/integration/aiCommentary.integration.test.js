import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { runSeed } from '../../server/src/db/seed.js';
import { createDeliveryService } from '../../server/src/services/scoring/commitDelivery.js';
import { createCommentaryService } from '../../server/src/services/commentary.service.js';
import { createGeminiCommentaryService } from '../../server/src/ai/geminiCommentary.service.js';
import { createRuntimeHooks } from '../../server/src/runtime.js';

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
  }, 120000);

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

  it('keeps templates only for individually rejected lines and saves valid lines in the same over', async () => {
    const geminiService = {
      generateOverCommentary: vi.fn(async () => ({
        1: 'Rohan Mehta works it into the gap for a single.',
        2: 'Rohan Mehta is out!',
        3: 'Rohan Mehta pushes it to deep cover for a single.',
      })),
    };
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
    for (let index = 0; index < 3; index += 1) {
      await delivery.commitDelivery('demo', ball());
    }

    const result = await commentaryService.processCompletedOver({
      matchId: 'demo',
      gameNo: 1,
      innings: 1,
      overNumber: 1,
    });

    expect(result).toMatchObject({ fallback: false, partial: true, replaced: 2 });
    expect(result.rejected[2]).toBeTruthy();
    expect(publish).toHaveBeenCalledTimes(2);
    expect(publish.mock.calls.map((call) => call[1].seq)).toEqual([1, 3]);
    const rows = await testDb.db.query(
      "select seq, commentary, commentary_source from balls where match_id = 'demo' order by seq",
    );
    expect(rows.rows[0]).toMatchObject({
      seq: 1,
      commentary: 'Rohan Mehta works it into the gap for a single.',
      commentary_source: 'gemini',
    });
    expect(rows.rows[1]).toMatchObject({ seq: 2, commentary_source: 'template' });
    expect(rows.rows[1].commentary).not.toBe('Rohan Mehta is out!');
    expect(rows.rows[2]).toMatchObject({
      seq: 3,
      commentary: 'Rohan Mehta pushes it to deep cover for a single.',
      commentary_source: 'gemini',
    });
  });

  it('triggers commentary off the live path when an over completes', async () => {
    let releaseGemini;
    const pendingGemini = new Promise((resolve) => {
      releaseGemini = resolve;
    });
    const geminiService = {
      generateOverCommentary: vi.fn(async (deliveries) => {
        await pendingGemini;
        return Object.fromEntries(
          deliveries.map((delivery) => [delivery.seq, `Completed over AI ${delivery.seq}`]),
        );
      }),
    };
    const commentaryPublish = vi.fn();
    const commentaryService = createCommentaryService({
      pool: testDb.pool,
      geminiService,
      publish: commentaryPublish,
      hub: { count: () => 1 },
      logger: silentLogger,
      maxAttempts: 1,
    });
    const ballPublish = vi.fn();
    const delivery = createDeliveryService({
      pool: testDb.pool,
      publish: ballPublish,
      logger: silentLogger,
      hooks: createRuntimeHooks({
        predictionService: { broadcastLeaderboard: vi.fn() },
        commentaryService,
        inningsSummaryService: { processInningsEnd: vi.fn() },
        logger: silentLogger,
      }),
    });

    for (let index = 0; index < 5; index += 1) {
      await delivery.commitDelivery('demo', ball());
    }
    const final = await delivery.commitDelivery('demo', ball());
    expect(final.overCompleted).toBe(true);
    expect(ballPublish).toHaveBeenCalledTimes(6);

    await vi.waitFor(() => expect(geminiService.generateOverCommentary).toHaveBeenCalledTimes(1));
    releaseGemini();
    await vi.waitFor(() => expect(commentaryPublish).toHaveBeenCalledTimes(6));

    const rows = await testDb.db.query(
      "select seq, commentary_source from balls where match_id = 'demo' order by seq",
    );
    expect(rows.rows.every((row) => row.commentary_source === 'gemini')).toBe(true);
  });

  it('runs commentary for an unfinished over when the innings ends all out', async () => {
    const geminiService = {
      generateOverCommentary: vi.fn(async (deliveries) =>
        Object.fromEntries(
          deliveries.map((delivery) => [delivery.seq, `Partial over AI ${delivery.seq}`]),
        ),
      ),
    };
    const commentaryPublish = vi.fn();
    const commentaryService = createCommentaryService({
      pool: testDb.pool,
      geminiService,
      publish: commentaryPublish,
      hub: { count: () => 1 },
      logger: silentLogger,
      maxAttempts: 1,
    });
    const summaryService = { processInningsEnd: vi.fn(async () => {}) };
    const delivery = createDeliveryService({
      pool: testDb.pool,
      logger: silentLogger,
      hooks: createRuntimeHooks({
        predictionService: { broadcastLeaderboard: vi.fn() },
        commentaryService,
        inningsSummaryService: summaryService,
        logger: silentLogger,
      }),
    });

    const results = [];
    for (let index = 0; index < 10; index += 1) {
      results.push(
        await delivery.commitDelivery(
          'demo',
          ball({
            batter: `Batter ${index + 1}`,
            batter_runs: 0,
            is_wicket: true,
            wicket_type: 'bowled',
          }),
        ),
      );
    }
    expect(results[9]).toMatchObject({
      overCompleted: false,
      inningsEnded: true,
    });

    await vi.waitFor(() => expect(commentaryPublish).toHaveBeenCalledTimes(10));
    expect(geminiService.generateOverCommentary).toHaveBeenCalledTimes(2);
    expect(
      geminiService.generateOverCommentary.mock.calls.map(([deliveries]) =>
        deliveries.map((row) => row.seq),
      ),
    ).toEqual([
      [1, 2, 3, 4, 5, 6],
      [7, 8, 9, 10],
    ]);
    expect(summaryService.processInningsEnd).toHaveBeenCalledTimes(1);
    const rows = await testDb.db.query(
      "select commentary_source from balls where match_id = 'demo'",
    );
    expect(rows.rows.every((row) => row.commentary_source === 'gemini')).toBe(true);
  });

  it('runs commentary once when the innings ends mid-over after the target is reached', async () => {
    await testDb.db.query(
      `update innings
       set status = 'completed', runs = 0, legal_balls = 6
       where match_id = 'demo' and game_no = 1 and innings_number = 1`,
    );
    await testDb.db.query(
      `insert into innings (match_id, game_no, innings_number, batting_team, bowling_team)
       values ('demo', 1, 2, 'Chennai Chargers', 'Mumbai Strikers')`,
    );
    const geminiService = {
      generateOverCommentary: vi.fn(async (deliveries) =>
        Object.fromEntries(
          deliveries.map((delivery) => [delivery.seq, `Chase AI ${delivery.seq}`]),
        ),
      ),
    };
    const commentaryPublish = vi.fn();
    const commentaryService = createCommentaryService({
      pool: testDb.pool,
      geminiService,
      publish: commentaryPublish,
      hub: { count: () => 1 },
      logger: silentLogger,
      maxAttempts: 1,
    });
    const delivery = createDeliveryService({
      pool: testDb.pool,
      logger: silentLogger,
      hooks: createRuntimeHooks({
        predictionService: { broadcastLeaderboard: vi.fn() },
        commentaryService,
        inningsSummaryService: { processInningsEnd: vi.fn(async () => {}) },
        logger: silentLogger,
      }),
    });

    await delivery.commitDelivery('demo', ball({ batter_runs: 0 }));
    await delivery.commitDelivery('demo', ball({ batter_runs: 0 }));
    const winningBall = await delivery.commitDelivery('demo', ball({ batter_runs: 1 }));
    expect(winningBall).toMatchObject({
      overCompleted: false,
      inningsEnded: true,
    });

    await vi.waitFor(() => expect(commentaryPublish).toHaveBeenCalledTimes(3));
    expect(geminiService.generateOverCommentary).toHaveBeenCalledTimes(1);
    expect(geminiService.generateOverCommentary.mock.calls[0][0].map((row) => row.seq)).toEqual([
      1, 2, 3,
    ]);
  });

  it('runs commentary only once when an innings ends on the final ball of an over', async () => {
    await testDb.db.query(
      `update innings
       set status = 'completed', runs = 0, legal_balls = 6
       where match_id = 'demo' and game_no = 1 and innings_number = 1`,
    );
    await testDb.db.query(
      `insert into innings (match_id, game_no, innings_number, batting_team, bowling_team)
       values ('demo', 1, 2, 'Chennai Chargers', 'Mumbai Strikers')`,
    );
    const geminiService = {
      generateOverCommentary: vi.fn(async (deliveries) =>
        Object.fromEntries(
          deliveries.map((delivery) => [delivery.seq, `Final ball AI ${delivery.seq}`]),
        ),
      ),
    };
    const commentaryPublish = vi.fn();
    const commentaryService = createCommentaryService({
      pool: testDb.pool,
      geminiService,
      publish: commentaryPublish,
      hub: { count: () => 1 },
      logger: silentLogger,
      maxAttempts: 1,
    });
    const summaryService = { processInningsEnd: vi.fn(async () => {}) };
    const delivery = createDeliveryService({
      pool: testDb.pool,
      logger: silentLogger,
      hooks: createRuntimeHooks({
        predictionService: { broadcastLeaderboard: vi.fn() },
        commentaryService,
        inningsSummaryService: summaryService,
        logger: silentLogger,
      }),
    });

    for (let index = 0; index < 5; index += 1) {
      await delivery.commitDelivery('demo', ball({ batter_runs: 0 }));
    }
    const final = await delivery.commitDelivery('demo', ball({ batter_runs: 1 }));
    expect(final).toMatchObject({
      overCompleted: true,
      inningsEnded: true,
    });

    await vi.waitFor(() => expect(commentaryPublish).toHaveBeenCalledTimes(6));
    expect(geminiService.generateOverCommentary).toHaveBeenCalledTimes(1);
    expect(geminiService.generateOverCommentary.mock.calls[0][0].map((row) => row.seq)).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
    await vi.waitFor(() => expect(summaryService.processInningsEnd).toHaveBeenCalledTimes(1));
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
