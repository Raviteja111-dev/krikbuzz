import { withTransaction } from '../db/transaction.js';
import { logger as defaultLogger } from '../utils/logger.js';

export class PredictionError extends Error {
  constructor(message, { status = 422, expose = true } = {}) {
    super(message);
    this.name = 'PredictionError';
    this.status = status;
    this.expose = expose;
  }
}

export const PREDICTION_BUCKETS = ['0-5', '6-10', '11+'];

function toPrediction(row) {
  return {
    id: row.id,
    match_id: row.match_id,
    game_no: row.game_no,
    innings: row.innings,
    over: row.over,
    bucket: row.bucket,
    status: row.status,
    points: row.points,
    actual_runs: row.actual_runs,
    created_at: row.created_at,
    scored_at: row.scored_at,
  };
}

function nextUnstartedOver(innings) {
  if (!innings || innings.legal_balls >= 120 || innings.wickets >= 10) return null;
  const currentOver = Math.floor(innings.legal_balls / 6) + 1;
  const nextOver = innings.legal_balls % 6 === 0 ? currentOver : currentOver + 1;
  return nextOver <= 20 ? nextOver : null;
}

export function resolvePredictionTargets({ game, innings }) {
  if (!game || !innings) return [];
  const targets = [];
  const nextOver = nextUnstartedOver(innings);
  if (nextOver !== null) {
    targets.push({ innings: innings.innings_number, over: nextOver });
  }
  if (innings.innings_number === 1) {
    targets.push({ innings: 2, over: 1 });
  }
  return targets;
}

export function validatePredictionBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new PredictionError('Invalid prediction request body', { status: 400 });
  }
  const { innings, over, bucket } = body;
  if (innings !== 1 && innings !== 2) {
    throw new PredictionError('innings must be 1 or 2', { status: 400 });
  }
  if (!Number.isInteger(over) || over < 1 || over > 20) {
    throw new PredictionError('over must be an integer between 1 and 20', { status: 400 });
  }
  if (!PREDICTION_BUCKETS.includes(bucket)) {
    throw new PredictionError('bucket must be one of "0-5", "6-10", "11+"', { status: 400 });
  }
  return { innings, over, bucket };
}

export function createPredictionService({ pool, publish = () => {}, logger = defaultLogger } = {}) {
  if (!pool || typeof pool.connect !== 'function') {
    throw new Error('createPredictionService requires a database pool');
  }

  async function getTargets(matchId) {
    const matchResult = await pool.query('select * from matches where id = $1', [matchId]);
    if (!matchResult.rows[0]) {
      throw new PredictionError('Match not found', { status: 404 });
    }
    const gameResult = await pool.query(
      "select * from match_games where match_id = $1 and status = 'in_progress' order by game_no desc limit 1",
      [matchId],
    );
    const game = gameResult.rows[0] ?? null;
    let innings = null;
    if (game) {
      const inningsResult = await pool.query(
        `select * from innings where match_id = $1 and game_no = $2 and status = 'in_progress'
         order by innings_number desc limit 1`,
        [matchId, game.game_no],
      );
      innings = inningsResult.rows[0] ?? null;
    }
    return {
      game_no: game?.game_no ?? null,
      current_innings: innings?.innings_number ?? null,
      targets: resolvePredictionTargets({ game, innings }),
    };
  }

  async function createPrediction(matchId, userId, body) {
    const input = validatePredictionBody(body);
    try {
      return await withTransaction(pool, async (client) => {
        const matchResult = await client.query(
          'select * from matches where id = $1 for update',
          [matchId],
        );
        const match = matchResult.rows[0];
        if (!match) throw new PredictionError('Match not found', { status: 404 });

        const gameResult = await client.query(
          "select * from match_games where match_id = $1 and status = 'in_progress' order by game_no desc limit 1",
          [matchId],
        );
        const game = gameResult.rows[0];
        if (!game) {
          throw new PredictionError('No active game is accepting predictions', { status: 409 });
        }

        const inningsResult = await client.query(
          `select * from innings where match_id = $1 and game_no = $2 and status = 'in_progress'
           order by innings_number desc limit 1`,
          [matchId, game.game_no],
        );
        const innings = inningsResult.rows[0];
        if (!innings) {
          throw new PredictionError('No active innings is accepting predictions', { status: 409 });
        }

        const targets = resolvePredictionTargets({ game, innings });
        const allowed = targets.some(
          (target) => target.innings === input.innings && target.over === input.over,
        );
        if (!allowed) {
          throw new PredictionError(
            'Prediction target over is not open for predictions',
            { status: 422 },
          );
        }

        const startedResult = await client.query(
          `select 1 from balls
           where match_id = $1 and game_no = $2 and innings = $3 and over_number = $4
           limit 1`,
          [matchId, game.game_no, input.innings, input.over],
        );
        if (startedResult.rows.length > 0) {
          throw new PredictionError(
            'Prediction target over has already started and is locked',
            { status: 422 },
          );
        }

        const insertResult = await client.query(
          `insert into predictions (user_id, match_id, game_no, innings, over, bucket)
           values ($1, $2, $3, $4, $5, $6)
           returning *`,
          [userId, matchId, game.game_no, input.innings, input.over, input.bucket],
        );
        return toPrediction(insertResult.rows[0]);
      });
    } catch (error) {
      if (error instanceof PredictionError) throw error;
      if (error?.code === '23505') {
        throw new PredictionError('You have already predicted this over', { status: 409 });
      }
      throw error;
    }
  }

  async function listMyPredictions(matchId, userId) {
    const matchResult = await pool.query('select id from matches where id = $1', [matchId]);
    if (!matchResult.rows[0]) {
      throw new PredictionError('Match not found', { status: 404 });
    }
    const result = await pool.query(
      `select * from predictions
       where match_id = $1 and user_id = $2
       order by game_no desc, innings asc, over asc`,
      [matchId, userId],
    );
    return result.rows.map(toPrediction);
  }

  async function getLeaderboard(matchId) {
    const matchResult = await pool.query('select id from matches where id = $1', [matchId]);
    if (!matchResult.rows[0]) {
      throw new PredictionError('Match not found', { status: 404 });
    }
    const result = await pool.query(
      `select p.user_id,
              pr.name,
              coalesce(sum(case when p.status = 'scored' then p.points else 0 end), 0)::int as points,
              count(*) filter (where p.status = 'scored' and p.points = 10)::int as correct_predictions,
              count(*) filter (where p.status = 'scored')::int as prediction_count
       from predictions p
       join profiles pr on pr.id = p.user_id
       where p.match_id = $1 and p.status = 'scored'
       group by p.user_id, pr.name
       order by points desc, correct_predictions desc, prediction_count desc, pr.name asc`,
      [matchId],
    );
    return result.rows.map((row, index) => ({
      rank: index + 1,
      user_id: row.user_id,
      name: row.name,
      points: row.points,
      correct_predictions: row.correct_predictions,
      prediction_count: row.prediction_count,
    }));
  }

  async function broadcastLeaderboard(matchId) {
    const leaderboard = await getLeaderboard(matchId);
    publish(matchId, { type: 'leaderboard', matchId, leaderboard });
    return leaderboard;
  }

  return {
    getTargets,
    createPrediction,
    listMyPredictions,
    getLeaderboard,
    broadcastLeaderboard,
  };
}
