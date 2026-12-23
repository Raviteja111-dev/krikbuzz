import { withTransaction } from '../../db/transaction.js';
import { logger as defaultLogger } from '../../utils/logger.js';
import {
  InvalidDeliveryError,
  generateTemplateCommentary,
  isLegalDelivery,
  normalizeDeliveryInput,
} from './rules.js';

export class ScoringError extends Error {
  constructor(message, { status = 500, expose = true } = {}) {
    super(message);
    this.name = 'ScoringError';
    this.status = status;
    this.expose = expose;
  }
}

export class MatchNotFoundError extends ScoringError {
  constructor(matchId) {
    super(`Match not found: ${matchId}`, { status: 404 });
    this.name = 'MatchNotFoundError';
  }
}

export class NoActiveInningsError extends ScoringError {
  constructor(matchId) {
    super(`No active innings can accept a delivery for match: ${matchId}`, { status: 409 });
    this.name = 'NoActiveInningsError';
  }
}

export { InvalidDeliveryError };

function toIso(value) {
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

export function toBallRow(ball) {
  return {
    seq: ball.seq,
    match_id: ball.match_id,
    game_no: ball.game_no,
    innings: ball.innings,
    over: ball.over_number,
    ball: ball.ball_number,
    batter: ball.batter,
    bowler: ball.bowler,
    batter_runs: ball.batter_runs,
    extra_type: ball.extra_type,
    extra_runs: ball.extra_runs,
    runs: ball.total_runs,
    total_runs: ball.total_runs,
    is_wicket: ball.is_wicket,
    wicket_type: ball.wicket_type,
    commentary: ball.commentary,
    created_at: toIso(ball.created_at),
  };
}

export function toBallEvent(ball) {
  return {
    type: 'ball',
    seq: ball.seq,
    matchId: ball.match_id,
    game_no: ball.game_no,
    innings: ball.innings,
    over: ball.over_number,
    ball: ball.ball_number,
    batter: ball.batter,
    bowler: ball.bowler,
    runs: ball.total_runs,
    batter_runs: ball.batter_runs,
    extras: ball.extra_runs,
    total_runs: ball.total_runs,
    wicket: ball.is_wicket,
    wicket_type: ball.wicket_type,
    commentary: ball.commentary,
    created_at: toIso(ball.created_at),
  };
}

export function createDeliveryService({
  pool,
  publish = () => {},
  hooks = {},
  logger = defaultLogger,
} = {}) {
  if (!pool || typeof pool.connect !== 'function') {
    throw new Error('createDeliveryService requires a database pool');
  }

  async function commitDelivery(matchId, deliveryInput, { source = 'simulator' } = {}) {
    if (typeof matchId !== 'string' || matchId.trim() === '') {
      throw new MatchNotFoundError(String(matchId));
    }

    const normalized = normalizeDeliveryInput(deliveryInput);
    const legal = isLegalDelivery(normalized.extra_type);

    const committed = await withTransaction(pool, async (client) => {
      const matchResult = await client.query(
        'select * from matches where id = $1 for update',
        [matchId],
      );
      const match = matchResult.rows[0];
      if (!match) throw new MatchNotFoundError(matchId);

      const gameResult = await client.query(
        "select * from match_games where match_id = $1 and status = 'in_progress' " +
          'order by game_no desc limit 1 for update',
        [matchId],
      );
      const game = gameResult.rows[0];
      if (!game) throw new NoActiveInningsError(matchId);

      const inningsResult = await client.query(
        "select * from innings where match_id = $1 and game_no = $2 and status = 'in_progress' " +
          'order by innings_number desc limit 1 for update',
        [matchId, game.game_no],
      );
      const innings = inningsResult.rows[0];
      if (!innings) throw new NoActiveInningsError(matchId);

      if (innings.legal_balls >= 120 || innings.wickets >= 10) {
        throw new NoActiveInningsError(matchId);
      }

      const overNumber = Math.floor(innings.legal_balls / 6) + 1;
      const ballNumber = (innings.legal_balls % 6) + 1;
      if (overNumber > 20) throw new NoActiveInningsError(matchId);

      const seq = match.last_seq + 1;
      const totalRuns = normalized.batter_runs + normalized.extra_runs;
      const commentary = normalized.commentary || generateTemplateCommentary(normalized);

      const ballResult = await client.query(
        `insert into balls (
          match_id, game_no, innings, seq, over_number, ball_number,
          batter, bowler, batter_runs, extra_type, extra_runs, total_runs,
          is_wicket, wicket_type, is_legal, commentary, commentary_source
        ) values (
          $1, $2, $3, $4, $5, $6,
          $7, $8, $9, $10, $11, $12,
          $13, $14, $15, $16, 'template'
        ) returning *`,
        [
          matchId,
          game.game_no,
          innings.innings_number,
          seq,
          overNumber,
          ballNumber,
          normalized.batter,
          normalized.bowler,
          normalized.batter_runs,
          normalized.extra_type,
          normalized.extra_runs,
          totalRuns,
          normalized.is_wicket,
          normalized.wicket_type,
          legal,
          commentary,
        ],
      );
      const ball = ballResult.rows[0];

      const newRuns = innings.runs + totalRuns;
      const newWickets = innings.wickets + (normalized.is_wicket ? 1 : 0);
      const newLegalBalls = innings.legal_balls + (legal ? 1 : 0);
      const overCompleted = legal && newLegalBalls % 6 === 0;

      let firstInningsRuns = null;
      if (innings.innings_number === 2) {
        const firstResult = await client.query(
          'select runs from innings where match_id = $1 and game_no = $2 and innings_number = 1',
          [matchId, game.game_no],
        );
        firstInningsRuns = firstResult.rows[0]?.runs ?? 0;
      }

      const allOut = newWickets >= 10;
      const oversDone = newLegalBalls >= 120;
      const targetReached = innings.innings_number === 2 && newRuns > firstInningsRuns;
      const inningsEnded = allOut || oversDone || targetReached;

      await client.query(
        `update innings
         set runs = $1, wickets = $2, legal_balls = $3, status = $4, completed_at = $5
         where id = $6`,
        [
          newRuns,
          newWickets,
          newLegalBalls,
          inningsEnded ? 'completed' : 'in_progress',
          inningsEnded ? new Date() : null,
          innings.id,
        ],
      );

      let settledPredictions = 0;
      if (overCompleted) {
        const overResult = await client.query(
          `select coalesce(sum(total_runs), 0)::int as runs
           from balls
           where match_id = $1 and game_no = $2 and innings = $3 and over_number = $4`,
          [matchId, game.game_no, innings.innings_number, overNumber],
        );
        const actualOverRuns = overResult.rows[0]?.runs ?? 0;
        const settleResult = await client.query(
          `update predictions
           set status = 'scored',
               actual_runs = $4,
               points = case
                 when bucket = case
                   when $4::int <= 5 then '0-5'
                   when $4::int <= 10 then '6-10'
                   else '11+'
                 end then 10
                 when (bucket = '6-10' and ($4::int < 6 or $4::int > 10))
                   or (bucket in ('0-5', '11+') and $4::int between 6 and 10) then 3
                 else 0
               end,
               scored_at = now()
           where match_id = $1 and game_no = $2 and innings = $3 and over = $5
             and status = 'pending'`,
          [matchId, game.game_no, innings.innings_number, actualOverRuns, overNumber],
        );
        settledPredictions = settleResult.rowCount ?? 0;
      }

      let nextInnings = null;
      let nextGameNo = null;
      const gameEnded = inningsEnded && innings.innings_number === 2;

      if (inningsEnded) {
        await client.query(
          `update predictions
           set status = 'void', points = null, actual_runs = null, scored_at = now()
           where match_id = $1 and game_no = $2 and innings = $3 and status = 'pending'`,
          [matchId, game.game_no, innings.innings_number],
        );

        if (innings.innings_number === 1) {
          const nextResult = await client.query(
            `insert into innings (match_id, game_no, innings_number, batting_team, bowling_team)
             values ($1, $2, 2, $3, $4) returning *`,
            [matchId, game.game_no, innings.bowling_team, innings.batting_team],
          );
          nextInnings = nextResult.rows[0];
        } else {
          await client.query(
            "update match_games set status = 'completed', completed_at = now() where id = $1",
            [game.id],
          );
          await client.query(
            `update predictions
             set status = 'void', points = null, actual_runs = null, scored_at = now()
             where match_id = $1 and game_no = $2 and status = 'pending'`,
            [matchId, game.game_no],
          );

          nextGameNo = game.game_no + 1;
          await client.query(
            "insert into match_games (match_id, game_no, status) values ($1, $2, 'in_progress')",
            [matchId, nextGameNo],
          );
          const nextResult = await client.query(
            `insert into innings (match_id, game_no, innings_number, batting_team, bowling_team)
             values ($1, $2, 1, $3, $4) returning *`,
            [matchId, nextGameNo, match.team1, match.team2],
          );
          nextInnings = nextResult.rows[0];
        }
      }

      const updatedMatch = await client.query(
        `update matches
         set last_seq = $1, current_game_no = $2, current_status = 'live', updated_at = now()
         where id = $3
         returning updated_at`,
        [seq, nextGameNo ?? match.current_game_no, matchId],
      );

      return {
        seq,
        ballRow: ball,
        ball: toBallEvent(ball),
        overCompleted,
        inningsEnded,
        gameEnded,
        nextGameNo,
        nextInnings: nextInnings
          ? {
              game_no: nextInnings.game_no,
              innings: nextInnings.innings_number,
              batting_team: nextInnings.batting_team,
              bowling_team: nextInnings.bowling_team,
            }
          : null,
        settledPredictions,
        source,
        updated_at: toIso(updatedMatch.rows[0]?.updated_at ?? new Date()),
      };
    });

    const event = committed.ball;
    const hookContext = { ...committed, matchId };

    try {
      publish(matchId, event, committed);
    } catch (error) {
      logger.warn('Post-commit ball publish failed', {
        matchId,
        seq: committed.seq,
        message: error?.message,
      });
    }

    const invokeHook = (name, payload) => {
      const hook = hooks[name];
      if (typeof hook !== 'function') return;
      try {
        const maybePromise = hook(payload);
        if (maybePromise && typeof maybePromise.catch === 'function') {
          maybePromise.catch((error) =>
            logger.warn(`Post-commit hook failed: ${name}`, {
              matchId,
              seq: committed.seq,
              message: error?.message,
            }),
          );
        }
      } catch (error) {
        logger.warn(`Post-commit hook failed: ${name}`, {
          matchId,
          seq: committed.seq,
          message: error?.message,
        });
      }
    };

    invokeHook('onBall', event);
    if (committed.overCompleted) invokeHook('onOverComplete', hookContext);
    if (committed.inningsEnded) invokeHook('onInningsEnd', hookContext);
    if (committed.gameEnded) invokeHook('onGameEnd', hookContext);

    return committed;
  }

  return { commitDelivery };
}
