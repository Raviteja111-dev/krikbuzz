import { deriveBattingState, round2, selectBowler } from '../services/scoring/rules.js';
import { buildDetailedScorecard } from '../services/scoring/detailedScorecard.js';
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
      `select * from matches
       order by case
         when id = 'demo' then 0
         when current_status = 'live' then 1
         when current_status = 'upcoming' then 2
         else 3
       end, id asc`,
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

    const battingTeam = innings?.batting_team ?? match.team1;
    const bowlingTeam = innings?.bowling_team ?? match.team2;
    const battingSquad = battingTeam === match.team1 ? match.team1_squad : match.team2_squad;
    const bowlingSquad = bowlingTeam === match.team1 ? match.team1_squad : match.team2_squad;

    let firstInningsRuns = null;
    if (innings && innings.innings_number === 2) {
      const firstResult = await pool.query(
        'select runs from innings where match_id = $1 and game_no = $2 and innings_number = 1',
        [match.id, gameNo],
      );
      firstInningsRuns = firstResult.rows[0]?.runs ?? null;
    }
    const target = firstInningsRuns !== null ? firstInningsRuns + 1 : null;
    const scorecard = buildDetailedScorecard({
      innings,
      balls,
      matchType: match.match_type ?? 'T20',
      inningsNumber: innings?.innings_number ?? 1,
      target,
      battingSquad,
    });
    const recentBalls = balls.slice(-RECENT_BALLS_LIMIT).map(toBallRow);

    const battingState = deriveBattingState({ squad: battingSquad, balls });
    const currentBowler = innings
      ? selectBowler({ bowlingSquad, legalBalls: innings.legal_balls ?? 0 })
      : null;

    let thisOver = [];
    if (innings) {
      const legalBalls = Math.max(0, innings.legal_balls ?? 0);
      let displayOver = Math.floor(legalBalls / 6) + 1;
      if (legalBalls > 0 && legalBalls % 6 === 0) displayOver -= 1;
      thisOver = balls
        .filter((ball) => (ball.over_number ?? ball.over) === displayOver)
        .map(toBallRow);
    }

    let chase = null;
    if (innings && innings.innings_number === 2) {
      const resolvedTarget = target ?? 1;
      const runsNeeded = Math.max(0, resolvedTarget - (innings.runs ?? 0));
      const ballsLeft = scorecard.balls_remaining;
      chase = {
        target: resolvedTarget,
        runs_needed: runsNeeded,
        balls_left: ballsLeft,
        required_run_rate: ballsLeft > 0 ? round2((runsNeeded * 6) / ballsLeft) : 0,
      };
    }

    return {
      id: match.id,
      name: match.name,
      team1: match.team1,
      team2: match.team2,
      game_no: gameNo,
      current_game_no: gameNo,
      current_innings: innings?.innings_number ?? 1,
      status: match.current_status,
      simulated: true,
      match_type: 'T20',
      batting_team: battingTeam,
      bowling_team: bowlingTeam,
      striker: battingState.striker ?? null,
      non_striker: battingState.nonStriker ?? null,
      current_bowler: currentBowler,
      this_over: thisOver,
      chase,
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
    let balls = [];
    if (game) {
      const inningsResult = await pool.query(
        `select * from innings
         where match_id = $1 and game_no = $2 and status = 'in_progress'
         order by innings_number desc
         limit 1`,
        [matchId, game.game_no],
      );
      innings = inningsResult.rows[0] ?? null;
      if (innings) {
        const ballsResult = await pool.query(
          `select * from balls
           where match_id = $1 and game_no = $2 and innings = $3
           order by seq asc`,
          [matchId, game.game_no, innings.innings_number],
        );
        balls = ballsResult.rows;
      }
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
      balls,
    };
  }

  return {
    findMatch,
    listMatches,
    listSnapshots,
    getSnapshot,
    listBallsSince,
    listRawBallsSince,
    getActiveState,
  };
}
