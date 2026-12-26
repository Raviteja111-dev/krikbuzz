import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { runSeed } from '../../server/src/db/seed.js';
import { createMatchesRepository } from '../../server/src/repositories/matches.repository.js';
import { createChatService } from '../../server/src/services/chat.service.js';
import { createPredictionService } from '../../server/src/services/predictions.service.js';
import { createAskService, ASK_REFUSAL } from '../../server/src/services/ask.service.js';
import { deriveBattingState } from '../../server/src/services/scoring/rules.js';
import {
  buildInningsFacts,
  buildTemplateInningsSummary,
} from '../../server/src/ai/geminiInningsSummary.service.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };

function parseSquad(value) {
  if (Array.isArray(value)) return value;
  try {
    return JSON.parse(value);
  } catch {
    return [];
  }
}

async function addUser(db, label) {
  const id = randomUUID();
  const name = `${label} Fan`;
  await db.query('insert into auth.users (id) values ($1)', [id]);
  await db.query(
    "insert into profiles (id, name, email, role) values ($1, $2, $3, 'fan')",
    [id, name, `${label.toLowerCase()}-${id.slice(0, 8)}@example.com`],
  );
  return { id, name };
}

describe('multi-match seed consistency and match isolation (PGlite)', () => {
  let testDb;
  let repository;

  beforeAll(async () => {
    testDb = await createTestDatabase();
    await runMigrations({ pool: testDb.pool, logger: silentLogger });
    await runSeed({ pool: testDb.pool, logger: silentLogger });
    repository = createMatchesRepository(testDb.pool);
  }, 120000);

  afterAll(async () => {
    await testDb?.close();
    testDb = null;
  });

  it('seeds four labelled simulated matches with live, upcoming and completed states', async () => {
    const snapshots = await repository.listSnapshots();
    expect(snapshots.map((match) => match.id)).toEqual([
      'demo',
      'live-2',
      'upcoming-1',
      'completed-1',
    ]);
    expect(snapshots.every((match) => match.simulated === true)).toBe(true);

    const [demo, live2, upcoming, completed] = snapshots;
    expect(demo).toMatchObject({
      status: 'live',
      current_innings: 1,
      last_seq: 0,
      recent_balls: [],
      chase: null,
    });
    expect(demo.scorecard).toMatchObject({ runs: 0, wickets: 0, legal_balls: 0, overs: '0.0' });
    expect(demo.striker).toEqual(expect.any(String));
    expect(demo.non_striker).toEqual(expect.any(String));

    expect(live2).toMatchObject({
      status: 'live',
      current_innings: 2,
      last_seq: 174,
      current_bowler: expect.any(String),
      striker: expect.any(String),
      non_striker: expect.any(String),
    });
    expect(live2.scorecard).toMatchObject({ runs: 34, wickets: 5, legal_balls: 49, overs: '8.1' });
    expect(live2.chase).toEqual({
      target: 146,
      runs_needed: 112,
      balls_left: 71,
      required_run_rate: 9.46,
    });
    expect(live2.recent_balls.length).toBeGreaterThan(0);
    expect(live2.recent_balls.every((ball) => ball.innings === 2)).toBe(true);
    expect(live2.this_over.every((ball) => ball.over === 9)).toBe(true);

    expect(upcoming).toMatchObject({
      status: 'upcoming',
      current_innings: 1,
      last_seq: 0,
      recent_balls: [],
      chase: null,
    });
    expect(upcoming.scorecard).toMatchObject({ runs: 0, wickets: 0, legal_balls: 0, overs: '0.0' });
    const upcomingGames = await testDb.db.query(
      "select 1 from match_games where match_id = 'upcoming-1'",
    );
    expect(upcomingGames.rows).toHaveLength(0);

    expect(completed).toMatchObject({
      status: 'completed',
      current_innings: 2,
      last_seq: 245,
    });
    expect(completed.scorecard).toMatchObject({
      runs: 197,
      wickets: 2,
      legal_balls: 115,
      overs: '19.1',
    });
    expect(completed.chase).toMatchObject({ target: 194, runs_needed: 0, balls_left: 5 });
  });

  it('keeps generated seed innings totals, summaries and striker progression consistent', async () => {
    const matches = await testDb.db.query(
      "select * from matches where id in ('live-2', 'completed-1') order by id",
    );

    for (const matchRow of matches.rows) {
      const inningsResult = await testDb.db.query(
        'select * from innings where match_id = $1 and game_no = 1 order by innings_number',
        [matchRow.id],
      );
      let totalBalls = 0;
      let maxSeq = 0;

      for (const innings of inningsResult.rows) {
        const ballsResult = await testDb.db.query(
          'select * from balls where match_id = $1 and game_no = 1 and innings = $2 order by seq asc',
          [matchRow.id, innings.innings_number],
        );
        const balls = ballsResult.rows;
        totalBalls += balls.length;
        maxSeq = Math.max(maxSeq, ...balls.map((ball) => ball.seq));

        expect(balls.length).toBeGreaterThan(0);
        expect(balls.reduce((sum, ball) => sum + ball.total_runs, 0)).toBe(innings.runs);
        expect(balls.filter((ball) => ball.is_wicket)).toHaveLength(innings.wickets);
        expect(balls.filter((ball) => ball.is_legal)).toHaveLength(innings.legal_balls);

        const battingSquad = parseSquad(
          innings.batting_team === matchRow.team1 ? matchRow.team1_squad : matchRow.team2_squad,
        );
        const replayed = [];
        for (const ball of balls) {
          const state = deriveBattingState({ squad: battingSquad, balls: replayed });
          expect(state.dismissed.has(ball.batter)).toBe(false);
          expect(ball.batter).toBe(state.striker);
          replayed.push(ball);
        }

        if (innings.status === 'completed') {
          const summaryResult = await testDb.db.query(
            'select * from innings_summaries where match_id = $1 and game_no = 1 and innings = $2',
            [matchRow.id, innings.innings_number],
          );
          const facts = buildInningsFacts({ innings, balls });
          const expected = buildTemplateInningsSummary(facts);
          expect(summaryResult.rows).toHaveLength(1);
          expect(summaryResult.rows[0]).toMatchObject({
            summary: expected.summary,
            highlights: expected.highlights,
            generation_source: 'template',
          });
        }
      }

      expect(totalBalls).toBe(matchRow.last_seq);
      expect(maxSeq).toBe(matchRow.last_seq);
      const game = await testDb.db.query(
        'select status from match_games where match_id = $1 and game_no = 1',
        [matchRow.id],
      );
      const expectedStatus = matchRow.id === 'completed-1' ? 'completed' : 'in_progress';
      expect(game.rows[0]?.status).toBe(expectedStatus);
    }
  });

  it('isolates ball feeds by match id', async () => {
    expect(await repository.listBallsSince('demo', 0)).toEqual([]);
    expect(await repository.listBallsSince('upcoming-1', 0)).toEqual([]);

    const live2Balls = await repository.listBallsSince('live-2', 0);
    const completedBalls = await repository.listBallsSince('completed-1', 0);
    expect(live2Balls).toHaveLength(174);
    expect(completedBalls).toHaveLength(245);
    expect(live2Balls.every((ball) => ball.match_id === 'live-2')).toBe(true);
    expect(completedBalls.every((ball) => ball.match_id === 'completed-1')).toBe(true);
    expect((await repository.listBallsSince('live-2', 170)).map((ball) => ball.seq)).toEqual([
      171, 172, 173, 174,
    ]);

    const rawCompleted = await repository.listRawBallsSince('completed-1', 240);
    expect(rawCompleted.map((ball) => ball.seq)).toEqual([241, 242, 243, 244, 245]);
    expect(rawCompleted.every((ball) => ball.match_id === 'completed-1')).toBe(true);
    expect((await repository.listBallsSince('missing', 0))).toBeNull();
  });

  it('isolates chat messages between matches while publishing to the right room', async () => {
    const fan = await addUser(testDb.db, 'Chat');
    const publish = vi.fn();
    const chatService = createChatService({
      pool: testDb.pool,
      moderationService: { moderateChatText: vi.fn(async () => ({ allowed: true })) },
      publish,
    });

    await chatService.createMessage('demo', fan, { text: 'Demo cheer' });
    await chatService.createMessage('live-2', fan, { text: 'Chase cheer' });

    expect((await chatService.listMessages('demo')).map((message) => message.text)).toEqual([
      'Demo cheer',
    ]);
    expect((await chatService.listMessages('live-2')).map((message) => message.text)).toEqual([
      'Chase cheer',
    ]);
    expect(publish).toHaveBeenCalledWith('demo', expect.objectContaining({ type: 'chat' }));
    expect(publish).toHaveBeenCalledWith('live-2', expect.objectContaining({ type: 'chat' }));
  });

  it('isolates prediction targets and leaderboards between matches', async () => {
    const fan = await addUser(testDb.db, 'Predictor');
    const predictions = createPredictionService({ pool: testDb.pool, logger: silentLogger });

    expect(await predictions.getTargets('demo')).toMatchObject({
      current_innings: 1,
      targets: [
        { innings: 1, over: 1 },
        { innings: 2, over: 1 },
      ],
    });
    expect(await predictions.getTargets('live-2')).toMatchObject({
      current_innings: 2,
      targets: [{ innings: 2, over: 10 }],
    });

    const demoPrediction = await predictions.createPrediction('demo', fan.id, {
      innings: 1,
      over: 1,
      bucket: '0-5',
    });
    const livePrediction = await predictions.createPrediction('live-2', fan.id, {
      innings: 2,
      over: 10,
      bucket: '6-10',
    });

    await testDb.db.query(
      "update predictions set status = 'scored', points = 10, actual_runs = 4, scored_at = now() where id = $1",
      [demoPrediction.id],
    );
    await testDb.db.query(
      "update predictions set status = 'scored', points = 3, actual_runs = 8, scored_at = now() where id = $1",
      [livePrediction.id],
    );

    expect((await predictions.listMyPredictions('demo', fan.id)).map((row) => row.over)).toEqual([1]);
    expect((await predictions.listMyPredictions('live-2', fan.id)).map((row) => row.over)).toEqual([
      10,
    ]);
    expect(await predictions.getLeaderboard('demo')).toMatchObject([
      { user_id: fan.id, points: 10, correct_predictions: 1, prediction_count: 1 },
    ]);
    expect(await predictions.getLeaderboard('live-2')).toMatchObject([
      { user_id: fan.id, points: 3, correct_predictions: 0, prediction_count: 1 },
    ]);
  });

  it('answers Ask questions from the requested match data only', async () => {
    const askService = createAskService({ pool: testDb.pool, logger: silentLogger });

    const demoAnswer = await askService.answerQuestion('demo', {
      question: 'What is the current score?',
    });
    expect(demoAnswer).toEqual({ answer: ASK_REFUSAL, grounded: false, intent: null });

    const liveAnswer = await askService.answerQuestion('live-2', {
      question: 'What is the current score?',
    });
    expect(liveAnswer).toEqual({
      answer: expect.stringContaining('Delhi Dynamos are 34/5 after 8.1 overs.'),
      grounded: true,
      intent: 'current_score',
    });
    expect(liveAnswer.answer).not.toMatch(/Mumbai Strikers|Bengaluru Blazers/);
  });
});
