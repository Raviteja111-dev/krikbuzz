import { logger as defaultLogger } from '../utils/logger.js';

export class TournamentsError extends Error {
  constructor(message, { status = 400 } = {}) {
    super(message);
    this.name = 'TournamentsError';
    this.status = status;
  }
}

const DEFAULT_RULES = {
  win: 2,
  tie: 1,
  no_result: 1,
  loss: 0,
  abandoned: 1,
};

function slugify(value) {
  return String(value ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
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

function oversToBalls(overs) {
  if (typeof overs === 'number' && Number.isFinite(overs)) {
    const whole = Math.floor(overs);
    const balls = Math.round((overs - whole) * 10);
    return whole * 6 + Math.min(Math.max(balls, 0), 5);
  }
  const text = String(overs ?? '').trim();
  const match = text.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) return 0;
  return Number(match[1]) * 6 + Math.min(Number(match[2]?.slice(0, 1) ?? 0) || 0, 5);
}

function formatOvers(balls) {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

export function maxOversForFormat(matchType) {
  const text = String(matchType ?? '').toLowerCase();
  if (/\bt10\b|10[ -]?over/.test(text)) return 10;
  if (/\bt20\b|20[ -]?over|\bipl\b/.test(text)) return 20;
  if (/\bodi\b|one[ -]?day|50[ -]?over/.test(text)) return 50;
  return null;
}

export function parseWinner(match, teamNames, scoreByTeam) {
  const status = String(match?.provider_status ?? match?.result ?? match?.status_text ?? '').toLowerCase();
  const allNames = teamNames.filter(Boolean);
  const info = Array.isArray(match?.team_info) ? match.team_info : [];
  const aliases = new Map();
  for (const name of allNames) {
    aliases.set(name.toLowerCase(), name);
    const found = info.find((item) => String(item?.name ?? '').toLowerCase() === name.toLowerCase());
    if (found?.short_name) aliases.set(String(found.short_name).toLowerCase(), name);
  }

  if (/\b(no result|abandoned|cancelled|canceled)\b/.test(status)) return 'no_result';
  if (/\b(tied|tie)\b/.test(status) && !/\b(won|win)\b/.test(status)) return 'tie';

  for (const [alias, canonical] of aliases) {
    if (!alias) continue;
    const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$).{0,40}\\bwon\\b`, 'i').test(status)) {
      return canonical;
    }
    if (new RegExp(`\\bwon\\b.{0,30}(?:by|for)\\s+${escaped}(?:[^a-z0-9]|$)`, 'i').test(status)) {
      return canonical;
    }
  }

  const byRuns = status.match(/won by\s+(\d+)\s+runs?/i);
  if (byRuns || /won by\s+(\d+)\s+wickets?/i.test(status)) {
    const scores = allNames
      .map((name) => ({ name, runs: scoreByTeam.get(name)?.runs }))
      .filter((entry) => Number.isFinite(entry.runs));
    if (scores.length >= 2) {
      scores.sort((a, b) => b.runs - a.runs);
      if (scores[0].runs !== scores[1].runs) return scores[0].name;
    }
  }
  if (/\b(tied|tie)\b/.test(status)) return 'tie';
  return null;
}

function resolveScoreTeam(entry, teamNames) {
  const explicit = String(entry?.team ?? '').trim();
  if (explicit) {
    const exact = teamNames.find((name) => name.toLowerCase() === explicit.toLowerCase());
    if (exact) return exact;
  }
  const label = `${entry?.inning ?? ''} ${entry?.team ?? ''}`.toLowerCase();
  const byLabel = teamNames.find((name) => label.includes(name.toLowerCase()));
  if (byLabel) return byLabel;
  for (const name of teamNames) {
    const words = name.split(/\s+/).filter((word) => word.length >= 4);
    if (words.some((word) => label.includes(word.toLowerCase()))) return name;
  }
  return null;
}

function scoresByTeam(match, teamNames) {
  const scores = Array.isArray(match?.score) ? match.score : parseJson(match?.score, []);
  const map = new Map();
  scores.forEach((entry, index) => {
    if (!entry || typeof entry !== 'object') return;
    const name = resolveScoreTeam(entry, teamNames);
    if (!name) return;
    const oversRaw = entry.overs ?? entry.o;
    const legalBalls = Number.isFinite(Number(entry.legal_balls))
      ? Number(entry.legal_balls)
      : oversToBalls(oversRaw);
    map.set(name, {
      order: index + 1,
      team: name,
      runs: Number(entry.runs ?? entry.r ?? 0) || 0,
      wickets: Math.min(10, Number(entry.wickets ?? entry.w ?? 0) || 0),
      overs: oversRaw ?? formatOvers(legalBalls),
      legal_balls: legalBalls,
    });
  });
  return map;
}

export function computeNetRunRate({ runsFor, ballsFor, runsAgainst, ballsAgainst }) {
  if (![ballsFor, ballsAgainst].every((value) => Number.isFinite(value) && value > 0)) return null;
  const value = (runsFor * 6) / ballsFor - (runsAgainst * 6) / ballsAgainst;
  return Math.round(value * 1000) / 1000;
}

export function computePointsTable(matches = [], { rules = DEFAULT_RULES, topN = 4 } = {}) {
  const teamRows = new Map();
  const ensureTeam = (name) => {
    if (!teamRows.has(name)) {
      teamRows.set(name, {
        team: name,
        played: 0,
        won: 0,
        lost: 0,
        tied: 0,
        no_result: 0,
        points: 0,
        runs_for: 0,
        balls_for: 0,
        runs_against: 0,
        balls_against: 0,
      });
    }
    return teamRows.get(name);
  };

  for (const match of matches) {
    const teamsRaw = parseJson(match?.teams, []);
    const namesFromTeams = Array.isArray(teamsRaw)
      ? teamsRaw.map((item) => (typeof item === 'string' ? item : item?.name)).filter(Boolean)
      : [];
    const teamNames =
      namesFromTeams.length >= 2
        ? namesFromTeams
        : [match?.team1, match?.team2].filter((name) => typeof name === 'string' && name.trim());
    if (teamNames.length < 2) continue;
    for (const name of teamNames.slice(0, 2)) ensureTeam(name);
    if (match?.status !== 'completed') continue;

    const [teamA, teamB] = teamNames;
    const a = ensureTeam(teamA);
    const b = ensureTeam(teamB);
    a.played += 1;
    b.played += 1;

    const winner = parseWinner(match, teamNames, scoresByTeam(match, teamNames));
    if (winner === 'tie') {
      a.tied += 1;
      b.tied += 1;
      a.points += rules.tie;
      b.points += rules.tie;
    } else if (winner === 'no_result') {
      a.no_result += 1;
      b.no_result += 1;
      a.points += rules.no_result;
      b.points += rules.no_result;
    } else if (winner === teamA || winner === teamB) {
      const winning = winner === teamA ? a : b;
      const losing = winner === teamA ? b : a;
      winning.won += 1;
      winning.points += rules.win;
      losing.lost += 1;
      losing.points += rules.loss;
    } else {
      a.no_result += 1;
      b.no_result += 1;
      a.points += rules.abandoned;
      b.points += rules.abandoned;
    }

    const scores = scoresByTeam(match, teamNames);
    const scoreA = scores.get(teamA);
    const scoreB = scores.get(teamB);
    const quotaBalls = maxOversForFormat(match?.match_type);
    const quota = quotaBalls ? quotaBalls * 6 : null;
    const effectiveBalls = (score) => {
      if (!score) return 0;
      if (score.wickets >= 10 && quota) return quota;
      return score.legal_balls;
    };
    if (scoreA && scoreB) {
      const ballsA = effectiveBalls(scoreA);
      const ballsB = effectiveBalls(scoreB);
      a.runs_for += scoreA.runs;
      a.balls_for += ballsA;
      a.runs_against += scoreB.runs;
      a.balls_against += ballsB;
      b.runs_for += scoreB.runs;
      b.balls_for += ballsB;
      b.runs_against += scoreA.runs;
      b.balls_against += ballsA;
    }
  }

  const rows = [...teamRows.values()].map((row) => {
    const nrr = computeNetRunRate({
      runsFor: row.runs_for,
      ballsFor: row.balls_for,
      runsAgainst: row.runs_against,
      ballsAgainst: row.balls_against,
    });
    return {
      team: row.team,
      played: row.played,
      won: row.won,
      lost: row.lost,
      tied: row.tied,
      no_result: row.no_result,
      points: row.points,
      net_run_rate: nrr ?? 0,
      nrr_display: nrr === null ? '—' : `${nrr >= 0 ? '+' : ''}${nrr.toFixed(3)}`,
      runs_for: row.runs_for,
      balls_for: row.balls_for,
      runs_against: row.runs_against,
      balls_against: row.balls_against,
      form: [],
    };
  });

  rows.sort((left, right) => {
    if (right.points !== left.points) return right.points - left.points;
    if (right.net_run_rate !== left.net_run_rate) return right.net_run_rate - left.net_run_rate;
    if (right.won !== left.won) return right.won - left.won;
    return left.team.localeCompare(right.team);
  });

  return rows.map((row, index) => ({
    ...row,
    position: index + 1,
    qualifies: index < Math.min(topN, rows.length),
    qualification_status: index < Math.min(topN, rows.length) ? 'qualification_place' : 'outside_places',
  }));
}

function isKnockout(match) {
  const label = `${match?.name ?? ''} ${match?.stage ?? ''} ${match?.match_stage ?? ''}`.toLowerCase();
  return /\b(final|semi[ -]?final|qualifier|eliminator|playoff|knockout|quarter[ -]?final)\b/.test(label);
}

function matchView(match) {
  const teamsRaw = parseJson(match?.teams, []);
  const teamNames = Array.isArray(teamsRaw)
    ? teamsRaw.map((item) => (typeof item === 'string' ? item : item?.name)).filter(Boolean)
    : [];
  const team1 = match?.team1 ?? teamNames[0] ?? '';
  const team2 = match?.team2 ?? teamNames[1] ?? '';
  const scores = scoresByTeam(match, [team1, team2].filter(Boolean));
  const winner = match?.status === 'completed' ? parseWinner(match, [team1, team2], scores) : null;
  return {
    id: match?.id ?? null,
    provider: match?.provider ?? null,
    source: match?.source ?? 'external',
    name: match?.name ?? `${team1} vs ${team2}`,
    match_type: match?.match_type ?? null,
    status: match?.status ?? null,
    stage: isKnockout(match) ? 'knockout' : 'league',
    team1,
    team2,
    venue: match?.venue ?? '',
    date: match?.date ?? match?.match_date ?? null,
    start_time: match?.start_time ?? null,
    provider_status: match?.provider_status ?? '',
    result: match?.status === 'completed' ? match?.provider_status ?? '' : '',
    winner: winner && winner !== 'tie' && winner !== 'no_result' ? winner : winner,
    score: Array.isArray(match?.score) ? match.score : parseJson(match?.score, []),
    group: match?.group ?? match?.group_name ?? null,
    knockout: isKnockout(match),
  };
}

export function buildTournamentView({
  id,
  name,
  source = 'external',
  provider = null,
  series_id = null,
  match_type = null,
  matches = [],
  rules = DEFAULT_RULES,
  qualificationPlaces = 4,
  generatedAt = new Date().toISOString(),
} = {}) {
  const views = matches.map((match) => matchView({ ...match, source: match.source ?? source }));
  const completed = views.filter((match) => match.status === 'completed');
  const fixtures = views.filter((match) => match.status === 'upcoming' || match.status === 'live');
  const knockoutMatches = views.filter((match) => match.knockout);
  const groupLabels = [
    ...new Set(views.map((match) => match.group).filter((label) => typeof label === 'string' && label.trim())),
  ];
  const groupNames = groupLabels.length > 0 ? groupLabels : ['Main'];
  const groups = groupNames.map((label) => {
    const groupMatches = groupLabels.length > 0 ? matches.filter((match) => (match.group ?? match.group_name) === label) : matches;
    const groupCompleted = groupMatches.filter((match) => match.status === 'completed');
    const standings = computePointsTable(groupMatches, { rules, topN: qualificationPlaces });
    return {
      id: slugify(label) || 'main',
      name: label,
      standings,
      qualification_places: Math.min(qualificationPlaces, standings.length),
      completed_matches: groupCompleted.length,
    };
  });
  const fallbackStandings = computePointsTable(matches, { rules, topN: qualificationPlaces });

  return {
    id,
    name,
    source,
    provider,
    series_id,
    match_type,
    generated_at: generatedAt,
    standings_source: 'calculated_from_completed_matches',
    official: false,
    source_note:
      'Official provider standings are not available from the connected provider plans, so this table is calculated from stored completed matches using the configured points rules and net run rate.',
    rules,
    qualification_places: qualificationPlaces,
    groups,
    standings: groups.length === 1 ? groups[0].standings : fallbackStandings,
    fixtures,
    completed_matches: completed,
    knockouts: knockoutMatches,
    counts: {
      matches: views.length,
      completed: completed.length,
      fixtures: fixtures.length,
      live: views.filter((match) => match.status === 'live').length,
      upcoming: views.filter((match) => match.status === 'upcoming').length,
      knockouts: knockoutMatches.length,
    },
  };
}

function tournamentIdentity(match) {
  if (match?.source === 'simulated' || match?.simulated === true) {
    return { id: 'krikbuzz-demo', name: 'Krikbuzz Demo Series', source: 'simulated', provider: null, series_id: null };
  }
  const name = match?.series_name?.trim?.() || match?.series?.trim?.() || null;
  const seriesId = match?.series_id?.trim?.() || null;
  if (name) {
    return { id: seriesId ? `series-${slugify(seriesId)}` : `series-${slugify(name)}`, name, source: 'external', provider: match?.provider ?? null, series_id: seriesId };
  }
  if (seriesId) {
    return { id: `series-${slugify(seriesId)}`, name: `Series ${seriesId}`, source: 'external', provider: match?.provider ?? null, series_id: seriesId };
  }
  return { id: 'unassigned', name: 'Other matches', source: 'external', provider: match?.provider ?? null, series_id: null };
}

export function createTournamentsService({
  pool = null,
  externalMatchesRepository = null,
  matchesRepository = null,
  logger = defaultLogger,
  now = () => new Date(),
  qualificationPlaces = 4,
} = {}) {
  if (!externalMatchesRepository && !matchesRepository && !pool) {
    throw new Error('createTournamentsService requires match repositories or a database pool');
  }

  async function loadRows() {
    const externalRows =
      typeof externalMatchesRepository?.listMatches === 'function'
        ? await externalMatchesRepository.listMatches()
        : [];
    const simulatedRows =
      typeof matchesRepository?.listMatches === 'function'
        ? await matchesRepository.listMatches()
        : [];
    const external = (Array.isArray(externalRows) ? externalRows : []).map((row) => ({
      ...row,
      source: 'external',
      series_name: row.series_name ?? null,
    }));
    const simulated = (Array.isArray(simulatedRows) ? simulatedRows : []).map((row) => ({
      ...row,
      source: 'simulated',
      status: row.current_status ?? row.status ?? 'upcoming',
      simulated: true,
    }));
    return [...external, ...simulated];
  }

  function groupMatches(rows) {
    const groups = new Map();
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const identity = tournamentIdentity(row);
      const existing = groups.get(identity.id) ?? { ...identity, matches: [] };
      existing.matches.push(row);
      groups.set(identity.id, existing);
    }
    return [...groups.values()].sort((a, b) => {
      if (a.source !== b.source) return a.source === 'external' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }

  async function listTournaments() {
    const groups = groupMatches(await loadRows());
    return groups.map((group) => {
      const completed = group.matches.filter((match) => match.status === 'completed').length;
      const live = group.matches.filter((match) => match.status === 'live').length;
      const upcoming = group.matches.filter((match) => match.status === 'upcoming').length;
      const matchType = group.matches.find((match) => match.match_type)?.match_type ?? null;
      return {
        id: group.id,
        name: group.name,
        source: group.source,
        provider: group.provider,
        series_id: group.series_id,
        match_type: matchType,
        counts: { matches: group.matches.length, completed, live, upcoming },
        official: false,
      };
    });
  }

  async function getTournament(id) {
    const key = String(id ?? '').trim();
    if (!key) throw new TournamentsError('Tournament id is required');
    const groups = groupMatches(await loadRows());
    const group =
      groups.find((item) => item.id === key) ??
      groups.find((item) => slugify(item.series_id ?? item.name) === key) ??
      null;
    if (!group) return null;
    const at = now();
    return buildTournamentView({
      id: group.id,
      name: group.name,
      source: group.source,
      provider: group.provider,
      series_id: group.series_id,
      match_type: group.matches.find((match) => match.match_type)?.match_type ?? null,
      matches: group.matches,
      qualificationPlaces,
      generatedAt: (at instanceof Date ? at : new Date(at)).toISOString(),
    });
  }

  return { listTournaments, getTournament };
}
