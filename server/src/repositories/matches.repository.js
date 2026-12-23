import { buildScorecard } from '../services/scoring/rules.js';
import { toBallRow } from '../services/scoring/commitDelivery.js';

function toIso(value) {
  if (value instanceof Date) return value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? new Date().toISOString() : parsed.toISOString();
}

function parseSquad(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizeMatchRow(row) {
  return {
    ...row,
    team1_squad: parseSquad(row.team1_squad),
    team2_squad: parseSquad(row.team2_squad),
  };
}

const RECENT_BALLS_LIMIT = 12;

export function createMatchesRepository(pool) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('createMatchesRepository requires a database pool');
  }

  async function listMatches() {
    const result = await pool.query(
      "select * from matches order by case when id = 'demo' then 0 else 1 end, created_at asc",
    );
    return result.rows.map(normalizeMatchRow);
  }

  async function findMatch(matchId) {
    const result = await pool.query('select * from matches where id = $1', [matchId]);
    return result.rows[0] ? normalizeMatchRow(result.rows[0]) : null;
  }

  async function buildSnapshot(match) {
    const gameResult = await pool.query(
      `select * from match_games
       where match_id = $1
       order by case when status = 'in_progress' then 0 else 1 end, game_no desc
       limit 1`,
      [match.id],
    );
    const game = gameResult.rows[0] ?? null;
    const gameNo = game?.game_no ?? match.current_game_no;

    const inningsResult = await pool.query(
      `select * from innings
       where match_id = $1 and game_no = $2
       order by case when status = 'in_progress' then 0 else 1 end, innings_number desc
       limit 1`,
      [match.id, gameNo],
    );
    const innings = inningsResult.rows[0] ?? null;

    let balls = [];
    if (innings) {
      const ballsResult = await pool.query(
        `select * from balls
         where match_id = $1 and game_no = $2 and innings = $3
         order by seq asc`,
        [match.id, gameNo, innings.innings_number],
      );
      balls = ballsResult.rows;
    }

    const scorecard = buildScorecard({ innings, balls });
    const recentBalls = balls.slice(-RECENT_BALLS_LIMIT).map(toBallRow);

    return {
      id: match.id,
      name: match.name,
      team1: match.team1,
      team2: match.team2,
      game_no: gameNo,
      current_game_no: gameNo,
      current_innings: innings?.innings_number ?? 1,
      status: match.current_status,
      batting_team: innings?.batting_team ?? match.team1,
      bowling_team: innings?.bowling_team ?? match.team2,
      scorecard,
      batters: scorecard.batters,
      bowlers: scorecard.bowlers,
      recent_balls: recentBalls,
      last_seq: match.last_seq,
      updated_at: toIso(match.updated_at),
    };
  }

  async function listSnapshots() {
    const matches = await listMatches();
    const snapshots = [];
    for (const match of matches) {
      snapshots.push(await buildSnapshot(match));
    }
    return snapshots;
  }

  async function getSnapshot(matchId) {
    const match = await findMatch(matchId);
    if (!match) return null;
    return buildSnapshot(match);
  }

  async function listBallsSince(matchId, since = 0, { limit = null } = {}) {
    const match = await findMatch(matchId);
    if (!match) return null;
    const params = [matchId, since];
    let sql = 'select * from balls where match_id = $1 and seq > $2 order by seq asc';
    if (Number.isInteger(limit) && limit > 0) {
      params.push(limit);
      sql += ` limit $${params.length}`;
    }
    const result = await pool.query(sql, params);
    return result.rows.map(toBallRow);
  }

  async function listRawBallsSince(matchId, since = 0, { limit = null } = {}) {
    const match = await findMatch(matchId);
    if (!match) return null;
    const params = [matchId, since];
    let sql = 'select * from balls where match_id = $1 and seq > $2 order by seq asc';
    if (Number.isInteger(limit) && limit > 0) {
      params.push(limit);
      sql += ` limit $${params.length}`;
    }
    const result = await pool.query(sql, params);
    return result.rows;
  }

  async function getActiveState(matchId) {
    const match = await findMatch(matchId);
    if (!match) return null;

    const gameResult = await pool.query(
      `select * from match_games
       where match_id = $1 and status = 'in_progress'
       order by game_no desc
       limit 1`,
      [matchId],
    );
    const game = gameResult.rows[0] ?? null;

    let innings = null;
    if (game) {
      const inningsResult = await pool.query(
        `select * from innings
         where match_id = $1 and game_no = $2 and status = 'in_progress'
         order by innings_number desc
         limit 1`,
        [matchId, game.game_no],
      );
      innings = inningsResult.rows[0] ?? null;
    }

    return {
      id: match.id,
      name: match.name,
      team1: match.team1,
      team2: match.team2,
      team1_squad: match.team1_squad,
      team2_squad: match.team2_squad,
      current_game_no: match.current_game_no,
      current_status: match.current_status,
      game_no: game?.game_no ?? match.current_game_no,
      game,
      innings,
    };
  }

  return {
    listMatches,
    listSnapshots,
    getSnapshot,
    listBallsSince,
    listRawBallsSince,
    getActiveState,
  };
}
