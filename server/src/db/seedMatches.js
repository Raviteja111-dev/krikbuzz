import { generateDeliveryInput } from '../services/scoring/generator.js';
import {
  generateTemplateCommentary,
  isLegalDelivery,
} from '../services/scoring/rules.js';
import {
  buildInningsFacts,
  buildTemplateInningsSummary,
} from '../ai/geminiInningsSummary.service.js';

const FULL_INNINGS_LEGAL_BALLS = 120;
const LIVE_CHASE_LEGAL_BALLS = 49;
const BALL_INSERT_CHUNK_SIZE = 50;

export const GENERATED_SEED_MATCHES = Object.freeze([
  Object.freeze({ id: 'live-2', kind: 'live' }),
  Object.freeze({ id: 'completed-1', kind: 'completed' }),
]);

const BALL_COLUMNS = Object.freeze([
  'match_id',
  'game_no',
  'innings',
  'seq',
  'over_number',
  'ball_number',
  'batter',
  'bowler',
  'batter_runs',
  'extra_type',
  'extra_runs',
  'total_runs',
  'is_wicket',
  'wicket_type',
  'is_legal',
  'commentary',
  'commentary_source',
]);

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

function hashString(value) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function simulateInnings({
  match,
  gameNo,
  inningsNumber,
  battingTeam,
  bowlingTeam,
  rng,
  startSeq = 0,
  stopAtLegalBalls = FULL_INNINGS_LEGAL_BALLS,
  target = null,
}) {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let seq = startSeq;
  const balls = [];

  while (legalBalls < stopAtLegalBalls && wickets < 10) {
    if (target !== null && runs >= target) break;

    const state = {
      id: match.id,
      team1: match.team1,
      team2: match.team2,
      team1_squad: match.team1_squad,
      team2_squad: match.team2_squad,
      innings: {
        innings_number: inningsNumber,
        batting_team: battingTeam,
        bowling_team: bowlingTeam,
        runs,
        wickets,
        legal_balls: legalBalls,
      },
      balls,
    };

    const input = generateDeliveryInput({ state, rng });
    const legal = isLegalDelivery(input.extra_type);
    const overNumber = Math.floor(legalBalls / 6) + 1;
    const ballNumber = (legalBalls % 6) + 1;
    const totalRuns = input.batter_runs + input.extra_runs;

    seq += 1;
    const row = {
      match_id: match.id,
      game_no: gameNo,
      innings: inningsNumber,
      seq,
      over_number: overNumber,
      ball_number: ballNumber,
      batter: input.batter,
      bowler: input.bowler,
      batter_runs: input.batter_runs,
      extra_type: input.extra_type,
      extra_runs: input.extra_runs,
      total_runs: totalRuns,
      is_wicket: input.is_wicket,
      wicket_type: input.wicket_type,
      is_legal: legal,
      commentary: generateTemplateCommentary(input),
      commentary_source: 'template',
    };
    balls.push(row);

    runs += totalRuns;
    if (input.is_wicket) wickets += 1;
    if (legal) legalBalls += 1;
  }

  return {
    seq,
    runs,
    wickets,
    legalBalls,
    balls,
    battingTeam,
    bowlingTeam,
  };
}

async function insertBalls(client, balls) {
  for (let start = 0; start < balls.length; start += BALL_INSERT_CHUNK_SIZE) {
    const chunk = balls.slice(start, start + BALL_INSERT_CHUNK_SIZE);
    const placeholders = chunk
      .map(
        (_, rowIndex) =>
          `(${BALL_COLUMNS.map(
            (_, columnIndex) => `$${rowIndex * BALL_COLUMNS.length + columnIndex + 1}`,
          ).join(', ')})`,
      )
      .join(', ');
    const values = chunk.flatMap((ball) => BALL_COLUMNS.map((column) => ball[column]));
    await client.query(
      `insert into balls (${BALL_COLUMNS.join(', ')}) values ${placeholders}`,
      values,
    );
  }
}

async function insertCompletedInnings(client, matchId, gameNo, innings) {
  await client.query(
    `insert into innings (
       match_id, game_no, innings_number, batting_team, bowling_team,
       runs, wickets, legal_balls, status, completed_at
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, 'completed', now())`,
    [
      matchId,
      gameNo,
      innings.inningsNumber,
      innings.battingTeam,
      innings.bowlingTeam,
      innings.runs,
      innings.wickets,
      innings.legalBalls,
    ],
  );
  await insertBalls(client, innings.balls);

  if (innings.balls.length === 0) return;
  const facts = buildInningsFacts({
    innings: {
      batting_team: innings.battingTeam,
      runs: innings.runs,
      wickets: innings.wickets,
      legal_balls: innings.legalBalls,
    },
    balls: innings.balls,
  });
  if (!facts) return;
  const content = buildTemplateInningsSummary(facts);
  await client.query(
    `insert into innings_summaries
       (match_id, game_no, innings, summary, highlights, generation_source)
     values ($1, $2, $3, $4, $5::jsonb, 'template')
     on conflict (match_id, game_no, innings) do nothing`,
    [
      matchId,
      gameNo,
      innings.inningsNumber,
      content.summary,
      JSON.stringify(content.highlights),
    ],
  );
}

async function insertInProgressInnings(client, matchId, gameNo, innings) {
  await client.query(
    `insert into innings (
       match_id, game_no, innings_number, batting_team, bowling_team,
       runs, wickets, legal_balls, status, completed_at
     ) values ($1, $2, $3, $4, $5, $6, $7, $8, 'in_progress', null)`,
    [
      matchId,
      gameNo,
      innings.inningsNumber,
      innings.battingTeam,
      innings.bowlingTeam,
      innings.runs,
      innings.wickets,
      innings.legalBalls,
    ],
  );
  await insertBalls(client, innings.balls);
}

async function seedMatch(client, { id, kind }) {
  const matchResult = await client.query('select * from matches where id = $1', [id]);
  const matchRow = matchResult.rows[0];
  if (!matchRow) return false;

  const existingGame = await client.query(
    'select 1 from match_games where match_id = $1 limit 1',
    [id],
  );
  if (existingGame.rows[0]) return false;

  const match = {
    ...matchRow,
    team1_squad: parseSquad(matchRow.team1_squad),
    team2_squad: parseSquad(matchRow.team2_squad),
  };
  if (match.team1_squad.length === 0 || match.team2_squad.length === 0) return false;

  const gameNo = 1;
  const rng = mulberry32(hashString(`${id}:seed:v1`));

  const firstInnings = simulateInnings({
    match,
    gameNo,
    inningsNumber: 1,
    battingTeam: match.team1,
    bowlingTeam: match.team2,
    rng,
  });

  const firstInningsRow = {
    ...firstInnings,
    inningsNumber: 1,
  };

  if (kind === 'completed') {
    await client.query(
      `insert into match_games (match_id, game_no, status, completed_at)
       values ($1, $2, 'completed', now())`,
      [id, gameNo],
    );
    await insertCompletedInnings(client, id, gameNo, firstInningsRow);

    const secondInnings = simulateInnings({
      match,
      gameNo,
      inningsNumber: 2,
      battingTeam: match.team2,
      bowlingTeam: match.team1,
      rng,
      startSeq: firstInnings.seq,
      target: firstInnings.runs + 1,
    });
    await insertCompletedInnings(client, id, gameNo, {
      ...secondInnings,
      inningsNumber: 2,
    });

    await client.query(
      `update matches
       set last_seq = $1, current_game_no = $2, current_status = 'completed', updated_at = now()
       where id = $3`,
      [secondInnings.seq, gameNo, id],
    );
    return true;
  }

  await client.query(
    `insert into match_games (match_id, game_no, status)
     values ($1, $2, 'in_progress')`,
    [id, gameNo],
  );
  await insertCompletedInnings(client, id, gameNo, firstInningsRow);

  const secondInnings = simulateInnings({
    match,
    gameNo,
    inningsNumber: 2,
    battingTeam: match.team2,
    bowlingTeam: match.team1,
    rng,
    startSeq: firstInnings.seq,
    stopAtLegalBalls: LIVE_CHASE_LEGAL_BALLS,
  });
  await insertInProgressInnings(client, id, gameNo, {
    ...secondInnings,
    inningsNumber: 2,
  });

  await client.query(
    `update matches
     set last_seq = $1, current_game_no = $2, current_status = 'live', updated_at = now()
     where id = $3`,
    [secondInnings.seq, gameNo, id],
  );
  return true;
}

export async function seedGeneratedMatches({ client, logger } = {}) {
  if (!client || typeof client.query !== 'function') {
    throw new Error('seedGeneratedMatches requires a database client');
  }

  let seeded = 0;
  for (const config of GENERATED_SEED_MATCHES) {
    const inserted = await seedMatch(client, config);
    if (inserted) {
      seeded += 1;
      logger?.info?.('Seeded generated match data', { matchId: config.id, kind: config.kind });
    }
  }
  return seeded;
}
