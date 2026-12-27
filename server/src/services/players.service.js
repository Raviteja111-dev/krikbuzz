import { logger as defaultLogger } from '../utils/logger.js';
import { formatOvers, isLegalDelivery, round2 } from './scoring/rules.js';
import { oversToLegalBalls } from './cricketDataProvider.js';

export class PlayersError extends Error {
  constructor(message, { status = 400 } = {}) {
    super(message);
    this.name = 'PlayersError';
    this.status = status;
  }
}

function parseJson(value, fallback) {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value);
    } catch {
      return fallback;
    }
  }
  return value;
}

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

function normalizeName(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function findTeamInLabel(label, teamNames) {
  const text = String(label ?? '').toLowerCase();
  return teamNames.find((name) => text.includes(name.toLowerCase())) ?? null;
}

function battingDismissalIsOut(entry) {
  if (entry.is_out === true) return true;
  const text = String(entry.dismissal ?? '').trim().toLowerCase();
  if (!text) return false;
  if (/^(not out|retired|absent|did not bat|dnb)/.test(text)) return false;
  return true;
}

function normalizeBattingEntry(entry) {
  const runs = Number(entry?.runs) || 0;
  const balls = Number(entry?.balls) || 0;
  const fours = Number(entry?.fours) || 0;
  const sixes = Number(entry?.sixes) || 0;
  const isOut = battingDismissalIsOut(entry);
  return {
    runs,
    balls,
    fours,
    sixes,
    strike_rate: entry?.strike_rate !== undefined && entry?.strike_rate !== null
      ? Number(entry.strike_rate)
      : balls > 0
        ? round2((runs * 100) / balls)
        : 0,
    is_out: isOut,
    dismissal: normalizeName(entry?.dismissal) || null,
  };
}

function normalizeBowlingEntry(entry) {
  const oversText = String(entry?.overs ?? '0');
  const legalBalls = Number.isFinite(Number(entry?.balls))
    ? Number(entry.balls)
    : oversToLegalBalls(oversText);
  const runs = Number(entry?.runs) || 0;
  const wickets = Number(entry?.wickets) || 0;
  return {
    balls: legalBalls,
    overs: legalBalls > 0 ? formatOvers(legalBalls) : oversText,
    runs,
    wickets,
    maidens: Number(entry?.maidens) || 0,
    economy:
      entry?.economy !== undefined && entry?.economy !== null
        ? Number(entry.economy)
        : legalBalls > 0
          ? round2((runs * 6) / legalBalls)
          : 0,
  };
}

function mergeAppearance(map, key, base, role, data) {
  const record = map.get(key) ?? {
    ...base,
    batting: null,
    bowling: null,
  };
  if (role === 'batting' && !record.batting) record.batting = normalizeBattingEntry(data);
  if (role === 'bowling' && !record.bowling) record.bowling = normalizeBowlingEntry(data);
  map.set(key, record);
}

function simulatedAppearanceKey(matchId, gameNo, player) {
  return `${matchId}:${gameNo}:${player.toLowerCase()}`;
}

function buildSimulatedAppearances(matchRows, ballRows) {
  const map = new Map();
  const matchById = new Map(matchRows.map((row) => [row.id, row]));

  for (const match of matchRows) {
    const squads = [
      ...(parseJson(match.team1_squad, []) ?? []),
      ...(parseJson(match.team2_squad, []) ?? []),
    ];
    for (const player of squads) {
      const name = normalizeName(player?.name);
      if (!name) continue;
      const team1Squad = parseJson(match.team1_squad, []) ?? [];
      const team2Squad = parseJson(match.team2_squad, []) ?? [];
      const team1Names = new Set(team1Squad.map((item) => normalizeName(item?.name)));
      const team2Names = new Set(team2Squad.map((item) => normalizeName(item?.name)));
      const key = simulatedAppearanceKey(match.id, match.current_game_no ?? 1, name);
      if (map.has(key)) continue;
      map.set(key, {
        source: 'simulated',
        provider: null,
        match_id: match.id,
        match_name: match.name,
        game_no: match.current_game_no ?? 1,
        match_type: 'T20',
        date: toIso(match.updated_at),
        status: match.current_status,
        player: name,
        team: team1Names.has(name) ? match.team1 : team2Names.has(name) ? match.team2 : null,
        opponent: team1Names.has(name) ? match.team2 : team2Names.has(name) ? match.team1 : null,
        result: match.current_status === 'completed' ? 'Completed (simulated)' : null,
        batting: null,
        bowling: null,
      });
    }
    void squads;
  }

  const grouped = new Map();
  for (const ball of ballRows) {
    const key = `${ball.match_id}:${ball.game_no}:${ball.innings}`;
    const list = grouped.get(key) ?? {
      match_id: ball.match_id,
      game_no: ball.game_no,
      innings: ball.innings,
      batting_team: ball.batting_team,
      bowling_team: ball.bowling_team,
      balls: [],
    };
    list.balls.push(ball);
    grouped.set(key, list);
  }

  for (const group of grouped.values()) {
    const match = matchById.get(group.match_id);
    if (!match) continue;
    const team1Squad = parseJson(match.team1_squad, []) ?? [];
    const team2Squad = parseJson(match.team2_squad, []) ?? [];
    const team1Names = new Set(team1Squad.map((item) => normalizeName(item?.name)));
    const team2Names = new Set(team2Squad.map((item) => normalizeName(item?.name)));
    const teamFor = (player) => {
      if (team1Names.has(player)) return match.team1;
      if (team2Names.has(player)) return match.team2;
      return null;
    };

    const batters = new Map();
    const bowlers = new Map();
    const bowlerOvers = new Map();
    for (const ball of group.balls) {
      const batterName = normalizeName(ball.batter);
      const bowlerName = normalizeName(ball.bowler);
      if (!batterName || !bowlerName) continue;
      const batter = batters.get(batterName) ?? {
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        is_out: false,
        dismissal: null,
      };
      const batterRuns = Number(ball.batter_runs) || 0;
      const extraRuns = Number(ball.extra_runs) || 0;
      if (ball.extra_type !== 'wide') batter.balls += 1;
      batter.runs += batterRuns;
      if (batterRuns === 4) batter.fours += 1;
      if (batterRuns === 6) batter.sixes += 1;
      if (ball.is_wicket) {
        batter.is_out = true;
        batter.dismissal = ball.wicket_type
          ? `${String(ball.wicket_type).replace(/_/g, ' ')} b ${bowlerName}`
          : `out b ${bowlerName}`;
      }
      batters.set(batterName, batter);

      const legal = ball.is_legal ?? isLegalDelivery(ball.extra_type);
      const bowler = bowlers.get(bowlerName) ?? {
        balls: 0,
        runs: 0,
        wickets: 0,
        maidens: 0,
      };
      if (legal) bowler.balls += 1;
      const conceded = batterRuns + (ball.extra_type === 'wide' || ball.extra_type === 'no_ball' ? extraRuns : 0);
      bowler.runs += conceded;
      if (ball.is_wicket && ball.wicket_type !== 'run_out') bowler.wickets += 1;
      bowlers.set(bowlerName, bowler);

      const overBucketKey = `${ball.over_number}|${bowlerName}`;
      const bucket = bowlerOvers.get(overBucketKey) ?? { legal: 0, conceded: 0 };
      if (legal) bucket.legal += 1;
      bucket.conceded += conceded;
      bowlerOvers.set(overBucketKey, bucket);
    }
    for (const [key, bucket] of bowlerOvers) {
      if (bucket.legal >= 6 && bucket.conceded === 0) {
        const name = key.split('|').slice(1).join('|');
        const bowler = bowlers.get(name);
        if (bowler) bowler.maidens += 1;
      }
    }

    const date = toIso(group.balls[0]?.created_at) ?? toIso(match.updated_at);
    const base = {
      source: 'simulated',
      provider: null,
      match_id: match.id,
      match_name: match.name,
      game_no: group.game_no,
      match_type: 'T20',
      date,
      status: match.current_status,
      result: match.current_status === 'completed' ? 'Completed (simulated)' : null,
    };
    for (const [name, batting] of batters) {
      const key = simulatedAppearanceKey(match.id, group.game_no, name);
      const team = teamFor(name) ?? group.batting_team ?? null;
      const opponent = team === match.team1 ? match.team2 : team === match.team2 ? match.team1 : null;
      mergeAppearance(
        map,
        key,
        { ...base, player: name, team, opponent },
        'batting',
        batting,
      );
    }
    for (const [name, bowling] of bowlers) {
      const key = simulatedAppearanceKey(match.id, group.game_no, name);
      const team = teamFor(name) ?? group.bowling_team ?? null;
      const opponent = team === match.team1 ? match.team2 : team === match.team2 ? match.team1 : null;
      mergeAppearance(
        map,
        key,
        { ...base, player: name, team, opponent },
        'bowling',
        { ...bowling, overs: formatOvers(bowling.balls) },
      );
    }
  }

  return [...map.values()];
}

function buildExternalAppearances(rows) {
  const map = new Map();
  for (const row of rows) {
    const scorecard = parseJson(row.scorecard, null);
    const teamsRaw = parseJson(row.teams, []);
    const teamNames = (Array.isArray(teamsRaw) ? teamsRaw : [])
      .map((team) => (typeof team === 'string' ? team : team?.name))
      .filter(Boolean);
    const inningsList = Array.isArray(scorecard?.innings) ? scorecard.innings : [];
    for (const innings of inningsList) {
      const battingTeam =
        findTeamInLabel(innings?.inning, teamNames) ?? normalizeName(innings?.inning) ?? null;
      const otherTeam =
        battingTeam && teamNames.length >= 2
          ? teamNames.find((name) => name !== battingTeam) ?? null
          : null;
      const bowlingTeam = otherTeam;
      const base = {
        source: 'external',
        provider: row.provider,
        match_id: row.id,
        match_name: row.name,
        game_no: null,
        match_type: row.match_type ?? null,
        date: toIso(row.start_time) ?? toIso(row.updated_at),
        status: row.status,
        result: row.provider_status || null,
      };
      for (const entry of Array.isArray(innings?.batting) ? innings.batting : []) {
        const name = normalizeName(entry?.name);
        if (!name) continue;
        const key = `${row.id}:${name.toLowerCase()}`;
        mergeAppearance(
          map,
          key,
          { ...base, player: name, team: battingTeam, opponent: otherTeam },
          'batting',
          entry,
        );
      }
      for (const entry of Array.isArray(innings?.bowling) ? innings.bowling : []) {
        const name = normalizeName(entry?.name);
        if (!name) continue;
        const key = `${row.id}:${name.toLowerCase()}`;
        mergeAppearance(
          map,
          key,
          { ...base, player: name, team: bowlingTeam, opponent: battingTeam },
          'bowling',
          entry,
        );
      }
    }
  }
  return [...map.values()];
}

function aggregateProfile(name, appearances) {
  const relevant = appearances.filter(
    (entry) => entry.player.toLowerCase() === name.toLowerCase(),
  );
  if (relevant.length === 0) return null;
  const displayName = relevant[0].player;
  const battingEntries = relevant.filter((entry) => entry.batting);
  const bowlingEntries = relevant.filter((entry) => entry.bowling);

  let runs = 0;
  let balls = 0;
  let fours = 0;
  let sixes = 0;
  let dismissals = 0;
  let notOuts = 0;
  let fifties = 0;
  let hundreds = 0;
  let highest = null;
  for (const entry of battingEntries) {
    const batting = entry.batting;
    runs += batting.runs;
    balls += batting.balls;
    fours += batting.fours;
    sixes += batting.sixes;
    if (batting.is_out) dismissals += 1;
    else notOuts += 1;
    if (batting.runs >= 100) hundreds += 1;
    else if (batting.runs >= 50) fifties += 1;
    if (
      highest === null ||
      batting.runs > highest.runs ||
      (batting.runs === highest.runs && !batting.is_out && highest.is_out)
    ) {
      highest = { runs: batting.runs, is_out: batting.is_out };
    }
  }
  const batting = {
    innings: battingEntries.length,
    runs,
    balls,
    fours,
    sixes,
    strike_rate: balls > 0 ? round2((runs * 100) / balls) : null,
    dismissals,
    not_outs: notOuts,
    average: dismissals > 0 ? round2(runs / dismissals) : null,
    highest_score: highest ? highest.runs : null,
    highest_not_out: highest ? !highest.is_out : false,
    fifties,
    hundreds,
  };

  let bowlingBalls = 0;
  let bowlingRuns = 0;
  let wickets = 0;
  let maidens = 0;
  let fiveWickets = 0;
  let best = null;
  for (const entry of bowlingEntries) {
    const bowling = entry.bowling;
    bowlingBalls += bowling.balls;
    bowlingRuns += bowling.runs;
    wickets += bowling.wickets;
    maidens += bowling.maidens;
    if (bowling.wickets >= 5) fiveWickets += 1;
    if (
      !best ||
      bowling.wickets > best.wickets ||
      (bowling.wickets === best.wickets && bowling.runs < best.runs)
    ) {
      best = { wickets: bowling.wickets, runs: bowling.runs };
    }
  }
  const bowling = {
    innings: bowlingEntries.length,
    balls: bowlingBalls,
    overs: formatOvers(bowlingBalls),
    runs: bowlingRuns,
    wickets,
    maidens,
    five_wickets: fiveWickets,
    economy: bowlingBalls > 0 ? round2((bowlingRuns * 6) / bowlingBalls) : null,
    average: wickets > 0 ? round2(bowlingRuns / wickets) : null,
    best:
      best && bowlingEntries.length > 0
        ? { wickets: best.wickets, runs: best.runs, figures: `${best.wickets}/${best.runs}` }
        : null,
  };

  const splitMap = new Map();
  for (const entry of relevant) {
    const formatKey = normalizeName(entry.match_type).toUpperCase() || 'UNKNOWN';
    const split = splitMap.get(formatKey) ?? {
      format: formatKey,
      matches: new Set(),
      batting: { innings: 0, runs: 0, balls: 0, dismissals: 0, highest: null, fifties: 0, hundreds: 0 },
      bowling: { innings: 0, balls: 0, runs: 0, wickets: 0, best: null },
    };
    split.matches.add(`${entry.match_id}:${entry.game_no ?? 1}`);
    if (entry.batting) {
      const b = entry.batting;
      split.batting.innings += 1;
      split.batting.runs += b.runs;
      split.batting.balls += b.balls;
      if (b.is_out) split.batting.dismissals += 1;
      if (b.runs >= 100) split.batting.hundreds += 1;
      else if (b.runs >= 50) split.batting.fifties += 1;
      if (split.batting.highest === null || b.runs > split.batting.highest) {
        split.batting.highest = b.runs;
      }
    }
    if (entry.bowling) {
      const b = entry.bowling;
      split.bowling.innings += 1;
      split.bowling.balls += b.balls;
      split.bowling.runs += b.runs;
      split.bowling.wickets += b.wickets;
      if (
        !split.bowling.best ||
        b.wickets > split.bowling.best.wickets ||
        (b.wickets === split.bowling.best.wickets && b.runs < split.bowling.best.runs)
      ) {
        split.bowling.best = { wickets: b.wickets, runs: b.runs, figures: `${b.wickets}/${b.runs}` };
      }
    }
    splitMap.set(formatKey, split);
  }
  const formatSplits = [...splitMap.values()]
    .map((split) => ({
      format: split.format,
      matches: split.matches.size,
      batting: {
        innings: split.batting.innings,
        runs: split.batting.runs,
        balls: split.batting.balls,
        strike_rate:
          split.batting.balls > 0
            ? round2((split.batting.runs * 100) / split.batting.balls)
            : null,
        dismissals: split.batting.dismissals,
        average:
          split.batting.dismissals > 0
            ? round2(split.batting.runs / split.batting.dismissals)
            : null,
        highest_score: split.batting.highest,
        fifties: split.batting.fifties,
        hundreds: split.batting.hundreds,
      },
      bowling: {
        innings: split.bowling.innings,
        balls: split.bowling.balls,
        overs: formatOvers(split.bowling.balls),
        runs: split.bowling.runs,
        wickets: split.bowling.wickets,
        economy:
          split.bowling.balls > 0
            ? round2((split.bowling.runs * 6) / split.bowling.balls)
            : null,
        average:
          split.bowling.wickets > 0
            ? round2(split.bowling.runs / split.bowling.wickets)
            : null,
        best: split.bowling.best,
      },
    }))
    .sort((left, right) => right.matches - left.matches || left.format.localeCompare(right.format));

  const teams = [...new Set(relevant.map((entry) => entry.team).filter(Boolean))];
  const sources = [...new Set(relevant.map((entry) => entry.source))];
  const matchKeys = new Set(
    relevant.map((entry) => `${entry.match_id}:${entry.game_no ?? 1}`),
  );
  const recent = [...relevant]
    .sort((a, b) => (new Date(b.date ?? 0).getTime() || 0) - (new Date(a.date ?? 0).getTime() || 0))
    .slice(0, 12)
    .map((entry) => ({
      match_id: entry.match_id,
      match_name: entry.match_name,
      source: entry.source,
      provider: entry.provider,
      match_type: entry.match_type,
      date: entry.date,
      status: entry.status,
      result: entry.result,
      team: entry.team,
      opponent: entry.opponent,
      batting: entry.batting,
      bowling: entry.bowling,
    }));

  return {
    found: true,
    name: displayName,
    teams,
    sources,
    matches: matchKeys.size,
    batting,
    bowling,
    format_splits: formatSplits,
    metadata: {
      available: false,
      role: null,
      batting_style: null,
      bowling_style: null,
      country: null,
      image_url: null,
      note: 'Career profile details (role, batting/bowling style, country, photo) are not supplied by connected cricket data providers.',
    },
    recent_performances: recent,
    stats_basis:
      'Aggregated only from match scorecards and ball-by-ball records stored by Krikbuzz. Not official career statistics.',
    data_notes: [
      'Coverage depends on matches synced from connected providers or simulated on this server.',
      'A batting average is shown only when at least one dismissal is recorded.',
    ],
  };
}

function compareMetric(key, label, a, b, { higherIsBetter = true, suffix = '' } = {}) {
  const aNum = typeof a === 'number' && Number.isFinite(a) ? a : null;
  const bNum = typeof b === 'number' && Number.isFinite(b) ? b : null;
  let winner = null;
  if (aNum !== null && bNum !== null) {
    if (aNum === bNum) winner = 'tie';
    else if (higherIsBetter) winner = aNum > bNum ? 'a' : 'b';
    else winner = aNum < bNum ? 'a' : 'b';
  }
  return {
    key,
    label,
    format: suffix,
    higher_is_better: higherIsBetter,
    a: aNum,
    b: bNum,
    winner,
    comparable: aNum !== null && bNum !== null,
  };
}

function buildComparison(a, b) {
  const ab = a?.batting ?? {};
  const bb = b?.batting ?? {};
  const abowl = a?.bowling ?? {};
  const bbowl = b?.bowling ?? {};
  const rows = [
    compareMetric('matches', 'Matches', a?.matches ?? null, b?.matches ?? null, { suffix: 'count' }),
    compareMetric('batting_innings', 'Batting innings', ab.innings ?? null, bb.innings ?? null, { suffix: 'count' }),
    compareMetric('runs', 'Runs', ab.innings ? ab.runs : null, bb.innings ? bb.runs : null, { suffix: 'runs' }),
    compareMetric('batting_balls', 'Balls faced', ab.innings ? ab.balls : null, bb.innings ? bb.balls : null, { suffix: 'count' }),
    compareMetric('strike_rate', 'Batting strike rate', ab.innings ? ab.strike_rate : null, bb.innings ? bb.strike_rate : null, { suffix: 'rate' }),
    compareMetric('batting_average', 'Batting average', ab.innings ? ab.average : null, bb.innings ? bb.average : null, { suffix: 'rate' }),
    compareMetric('highest', 'Highest score', ab.innings ? ab.highest_score : null, bb.innings ? bb.highest_score : null, { suffix: 'runs' }),
    compareMetric('fifties', 'Fifties', ab.innings ? ab.fifties : null, bb.innings ? bb.fifties : null, { suffix: 'count' }),
    compareMetric('hundreds', 'Hundreds', ab.innings ? ab.hundreds : null, bb.innings ? bb.hundreds : null, { suffix: 'count' }),
    compareMetric('fours', 'Fours', ab.innings ? ab.fours : null, bb.innings ? bb.fours : null, { suffix: 'count' }),
    compareMetric('sixes', 'Sixes', ab.innings ? ab.sixes : null, bb.innings ? bb.sixes : null, { suffix: 'count' }),
    compareMetric('bowling_innings', 'Bowling innings', abowl.innings ?? null, bbowl.innings ?? null, { suffix: 'count' }),
    compareMetric('wickets', 'Wickets', abowl.innings ? abowl.wickets : null, bbowl.innings ? bbowl.wickets : null, { suffix: 'count' }),
    compareMetric('economy', 'Bowling economy', abowl.innings ? abowl.economy : null, bbowl.innings ? bbowl.economy : null, {
      higherIsBetter: false,
      suffix: 'rate',
    }),
    compareMetric('bowling_average', 'Bowling average', abowl.innings ? abowl.average : null, bbowl.innings ? bbowl.average : null, {
      higherIsBetter: false,
      suffix: 'rate',
    }),
    compareMetric('maidens', 'Maidens', abowl.innings ? abowl.maidens : null, bbowl.innings ? bbowl.maidens : null, { suffix: 'count' }),
    compareMetric('five_wickets', 'Five-wicket hauls', abowl.innings ? abowl.five_wickets : null, bbowl.innings ? bbowl.five_wickets : null, { suffix: 'count' }),
    compareMetric(
      'best_wickets',
      'Best bowling wickets',
      abowl.best ? abowl.best.wickets : null,
      bbowl.best ? bbowl.best.wickets : null,
      { suffix: 'count' },
    ),
  ];
  return rows;
}

export function createPlayersService({
  pool,
  logger = defaultLogger,
} = {}) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('createPlayersService requires a database pool');
  }

  async function loadAppearances() {
    const externalResult = await pool.query(
      `select id, provider, name, match_type, status, provider_status, match_date, start_time,
              teams, scorecard, commentary, updated_at
       from external_matches
       where scorecard is not null
       order by coalesce(start_time, updated_at) desc`,
    );
    const matchResult = await pool.query(
      `select id, name, team1, team2, team1_squad, team2_squad, current_status, current_game_no,
              created_at, updated_at
       from matches`,
    );
    const ballResult = await pool.query(
      `select b.match_id, b.game_no, b.innings, b.over_number, b.batter, b.bowler,
              b.batter_runs, b.extra_runs, b.extra_type, b.is_wicket, b.wicket_type,
              b.is_legal, b.created_at, i.batting_team, i.bowling_team
       from balls b
       left join innings i
         on i.match_id = b.match_id and i.game_no = b.game_no and i.innings_number = b.innings
       order by b.match_id, b.game_no, b.innings, b.seq`,
    );
    const external = buildExternalAppearances(externalResult.rows);
    const simulated = buildSimulatedAppearances(matchResult.rows, ballResult.rows);
    return [...external, ...simulated];
  }

  async function listPlayers({ query = '', limit = 50 } = {}) {
    const search = normalizeName(query).toLowerCase();
    const safeLimit = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 100) : 50;
    const appearances = await loadAppearances();
    const map = new Map();
    for (const entry of appearances) {
      const key = entry.player.toLowerCase();
      const item = map.get(key) ?? {
        name: entry.player,
        teams: new Set(),
        sources: new Set(),
        matches: new Set(),
        batting_appearances: 0,
        bowling_appearances: 0,
      };
      if (entry.team) item.teams.add(entry.team);
      item.sources.add(entry.source);
      item.matches.add(`${entry.match_id}:${entry.game_no ?? 1}`);
      if (entry.batting) item.batting_appearances += 1;
      if (entry.bowling) item.bowling_appearances += 1;
      map.set(key, item);
    }
    return [...map.values()]
      .filter((item) => !search || item.name.toLowerCase().includes(search))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, safeLimit)
      .map((item) => ({
        name: item.name,
        teams: [...item.teams],
        sources: [...item.sources],
        matches: item.matches.size,
        batting_appearances: item.batting_appearances,
        bowling_appearances: item.bowling_appearances,
      }));
  }

  async function getPlayerProfile(name) {
    const requested = normalizeName(name);
    if (!requested) return null;
    const appearances = await loadAppearances();
    return aggregateProfile(requested, appearances);
  }

  async function comparePlayers(playerA, playerB) {
    const nameA = normalizeName(playerA);
    const nameB = normalizeName(playerB);
    if (!nameA || !nameB) {
      throw new PlayersError('Both player names are required for a comparison.');
    }
    if (nameA.length > 80 || nameB.length > 80) {
      throw new PlayersError('Player names must be 80 characters or fewer.');
    }
    const appearances = await loadAppearances();
    const profileA = aggregateProfile(nameA, appearances);
    const profileB = aggregateProfile(nameB, appearances);
    const missing = [];
    if (!profileA) missing.push(nameA);
    if (!profileB) missing.push(nameB);
    return {
      available: Boolean(profileA && profileB),
      missing,
      player_a: profileA,
      player_b: profileB,
      comparison: profileA && profileB ? buildComparison(profileA, profileB) : [],
      notes: [
        'Comparison uses only stored Krikbuzz records; sample sizes may differ by format, competition and provider coverage.',
        'Metrics with no stored data are shown as unavailable rather than estimated.',
      ],
    };
  }

  return { listPlayers, getPlayerProfile, comparePlayers, listPlayerNames: async () => (await listPlayers({ limit: 100 })).map((item) => item.name) };
}
