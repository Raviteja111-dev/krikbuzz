import { randomUUID } from 'node:crypto';
import { logger as defaultLogger } from '../utils/logger.js';

export class IntelligenceError extends Error {
  constructor(message, { status = 400, expose = true } = {}) {
    super(message);
    this.name = 'IntelligenceError';
    this.status = status;
    this.expose = expose;
  }
}

export const INTELLIGENCE_MAX_LENGTH = 500;
export const INTELLIGENCE_REFUSAL =
  "I don't have enough stored cricket data to answer that yet.";

function toIso(value) {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value.toISOString();
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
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

function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function lower(value) {
  return cleanText(value).toLowerCase();
}

function oversFromBalls(legalBalls) {
  const balls = Math.max(0, Number(legalBalls) || 0);
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

function scoreLine(score) {
  if (!score) return '';
  const team = score.team || score.inning || 'Team';
  return `${team} ${Number(score.runs) || 0}/${Number(score.wickets) || 0} (${score.overs ?? oversFromBalls(score.legal_balls)} ov)`;
}

function titleCaseWords(value) {
  return cleanText(value)
    .replace(/^(?:the|a|an)\s+/i, '')
    .replace(/[?!.]+$/g, '')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function classifyIntelligenceQuestion(question) {
  const text = lower(question);
  if (!text) return 'unsupported';

  if (
    /\b(compare|comparison|who is better|who has more|better (?:batter|bowler|batsman|player)|head[ -]?to[ -]?head between players)\b/.test(
      text,
    ) ||
    /\b(?:vs\.?|versus)\b/.test(text) &&
      /\b(?:stats?|statistics|comparison|record)\b/.test(text) &&
      !/\b(?:match|score|result|won|win|fixture)\b/.test(text)
  ) {
    return 'player_comparison';
  }

  if (
    /\b(points? table|standings?|league table|table|qualif(?:y|ied|ication)|who (?:is|are) (?:top|first|leading)|top of the (?:table|standings)|rankings?)\b/.test(
      text,
    ) &&
    !/\b(?:batting|bowling|run scorer|wicket taker)\b/.test(text)
  ) {
    return 'tournament_standings';
  }

  if (
    /\b(fixtures?|schedule|upcoming (?:matches?|games?|fixtures?)|next match(?:es)?|knockouts?|semi[ -]?finals?|quarter[ -]?finals?|eliminator|qualifier)\b/.test(
      text,
    ) &&
    !/\b(final score|final result|completed)\b/.test(text)
  ) {
    return 'tournament_fixtures';
  }

  if (
    /\b(live matches|matches (?:that (?:are )?|are )?live|which matches are (?:live|on)|what(?:'s| is) live|current matches|matches on (?:the )?air)\b/.test(
      text,
    )
  ) {
    return 'live_matches';
  }

  if (
    /\b(rules?|laws?|what is (?:a |an )?(?:wide|no[ -]?ball|bye|leg bye|leg[ -]?bye|maiden|duck|golden duck|powerplay|free hit|super over|googly|yorker|bouncer|lbw|follow[ -]?on|strike rate|economy(?:\s+rate)?|average|net run rate|nrr|dls|duckworth)|what does (?:dls|nrr|lbw|wide|no[ -]?ball|powerplay|maiden) mean|how many (?:overs|balls|players|wickets|innings).*(?:t20|t10|odi|test|over|team|cricket)|how is (?:net run rate|nrr|strike rate|economy) (?:calculated|worked)|difference between (?:a )?(?:wide|no[ -]?ball|test|odi|t20)|what is (?:a )?(?:test match|odi|t20|t10|cricket)|history of cricket)\b/.test(
      text,
    )
  ) {
    return 'general_cricket';
  }

  if (
    /\b(history|historical|past matches?|past results?|previous matches?|previous results?|earlier matches?|last time|head[ -]?to[ -]?head|completed matches?|recent (?:matches?|results?)|who won|match results?|results? between|scorecard history)\b/.test(
      text,
    )
  ) {
    return 'match_history';
  }

  if (
    /\b(player|batsman|batter|bowler|all[ -]?rounder|profile|career stats?|player stats?|batting stats?|bowling stats?|strike rate of|economy of|batting average of|bowling average of|how many runs has|how many wickets has)\b/.test(
      text,
    ) &&
    !/\b(?:points? table|standings?|fixtures?|schedule|live matches)\b/.test(text)
  ) {
    return 'player_profile';
  }

  if (
    /\b(score|scorecard|status|live|batting|bowling|who is (?:batting|at the crease|bowling)|striker|non[ -]?striker|target|chase|current match|this match|match info|match update|innings|overs|run rate|required run rate|last over|recent deliveries|boundaries|who won the match|match result|venue|start time|when does|where is .* playing|playing right now|currently playing)\b/.test(
      text,
    ) ||
    /\b(?:score|match|game)\b/.test(text) ||
    /\bvs\.?\b/.test(text)
  ) {
    return 'match_info';
  }

  if (/\bcricket\b/.test(text)) return 'general_cricket';
  return 'unsupported';
}

export const GENERAL_CRICKET_TOPICS = [
  {
    id: 'players_per_team',
    patterns: [/\bhow many players (?:are )?(?:in|on) (?:a |each )?(?:cricket )?team\b/i, /\bhow many players (?:does|do) (?:a |each )?(?:cricket )?team (?:have|have on the field)\b/i],
    answer:
      'A cricket team fields 11 players, with a 12th player usually allowed as a substitute fielder in international matches (substitutes cannot bat or bowl unless concussion rules apply).',
    facts: { players_per_side: 11, substitute_fielder: true },
  },
  {
    id: 'balls_per_over',
    patterns: [/\bhow many (?:legal )?balls (?:are there )?in an over\b/i, /\bhow many balls in an over\b/i],
    answer: 'Each over consists of six legal deliveries. Wides and no-balls do not count as legal balls and must be re-bowled.',
    facts: { legal_balls_per_over: 6 },
  },
  {
    id: 'format_overs',
    patterns: [/\bhow many overs.*\b(?:t20|t10|odi|one[ -]?day|50[ -]?over|test)\b/i, /\b(?:overs|length).*\b(?:t20|t10|odi|test match)\b/i],
    answer:
      'Overs per side: T20 matches are 20 overs, T10 matches are 10 overs, ODI matches are 50 overs, and a Test match is played over five scheduled days with two innings per side (90 overs per day are scheduled).',
    facts: { t20_overs: 20, t10_overs: 10, odi_overs: 50, test_days: 5, test_overs_per_day: 90 },
  },
  {
    id: 'net_run_rate',
    patterns: [/\bnet run rate\b/i, /\bnrr\b/i],
    answer:
      "Net run rate (NRR) is calculated as (runs scored per over) minus (runs conceded per over), using the overs actually faced and bowled. If a team is bowled out before its full quota, the full quota of overs is used in the calculation. Only matches with a decided result count.",
    facts: {
      formula: '(runs_for / overs_faced) - (runs_against / overs_bowled)',
      bowled_out_uses_full_quota: true,
    },
  },
  {
    id: 'wide',
    patterns: [/\bwhat is a wide\b/i, /\bwide ball\b/i, /\bwhat does wide mean\b/i],
    answer:
      'A wide is an illegal delivery that is too far outside the batter\'s reach for a normal cricket shot. It adds one run to the batting side as an extra, does not count as a legal ball, and must be re-bowled in the same over.',
    facts: { run_awarded: 1, legal_ball: false },
  },
  {
    id: 'no_ball',
    patterns: [/\bwhat is a no[ -]?ball\b/i, /\bno[ -]?ball rule\b/i],
    answer:
      'A no-ball is an illegal delivery — most commonly when the bowler oversteps the crease. It awards one run to the batting side, does not count as a legal ball, and in limited-overs cricket the next delivery is a free hit.',
    facts: { run_awarded: 1, legal_ball: false, limited_overs_free_hit: true },
  },
  {
    id: 'free_hit',
    patterns: [/\bfree hit\b/i],
    answer:
      'A free hit is the delivery after a front-foot no-ball in limited-overs cricket. On a free hit the batter can only be run out (including stumped or hit wicket is not allowed) and the fielding side cannot change the field unless the batters change ends.',
    facts: { follows: 'no-ball', limited_overs_only: true },
  },
  {
    id: 'powerplay',
    patterns: [/\bpowerplay\b/i, /\bpower play\b/i],
    answer:
      'A powerplay is a fielding-restriction phase of an innings. In T20 cricket the first six overs are a powerplay with limited fielders outside the 30-yard circle; in ODIs the main powerplay is the first 10 overs.',
    facts: { t20_powerplay_overs: 6, odi_powerplay_overs: 10 },
  },
  {
    id: 'maiden_over',
    patterns: [/\bmaiden over\b/i],
    answer:
      'A maiden over is an over in which the bowler concedes no runs. Six legal balls must be bowled in the over for it to count as a maiden.',
    facts: { runs_conceded: 0, legal_balls: 6 },
  },
  {
    id: 'duck',
    patterns: [/\bgolden duck\b/i, /\bwhat is a duck\b/i],
    answer:
      'A duck is a batter being dismissed without scoring a run. A golden duck is being dismissed on the very first ball faced.',
    facts: { duck_runs: 0, golden_duck_balls: 1 },
  },
  {
    id: 'dls',
    patterns: [/\bdls\b/i, /\bduckworth[ -]?lewis/i],
    answer:
      'DLS stands for Duckworth-Lewis-Stern, the method used to calculate a revised target for the team batting second when rain or another interruption shortens the match.',
    facts: { used_for: 'rain-affected limited-overs matches' },
  },
  {
    id: 'lbw',
    patterns: [/\bwhat is lbw\b/i, /\bleg before wicket\b/i],
    answer:
      'LBW means leg before wicket: the batter is out when the ball would have hit the wicket but was intercepted by the batter\'s body (usually the pad) before hitting the bat, subject to the umpire\'s judgement of line and height.',
    facts: { dismissal: 'leg before wicket' },
  },
  {
    id: 'strike_rate',
    patterns: [/\bstrike rate\b/i],
    answer:
      'Batting strike rate measures how quickly a batter scores: runs scored divided by balls faced, multiplied by 100. A bowling economy rate measures runs conceded per over.',
    facts: { batting_strike_rate_formula: '(runs / balls faced) * 100', economy_formula: 'runs conceded / overs bowled' },
  },
  {
    id: 'economy_rate',
    patterns: [/\beconomy rate\b/i],
    answer:
      'Bowling economy rate is the average number of runs a bowler concedes per over, calculated as runs conceded divided by overs bowled.',
    facts: { formula: 'runs conceded / overs bowled' },
  },
  {
    id: 'super_over',
    patterns: [/\bsuper over\b/i],
    answer:
      'A Super Over is a tie-breaker used in limited-overs cricket when scores are level. Each side bats for one six-ball over (with a maximum of two wickets) and the side scoring more runs wins; persistent ties can lead to repeated Super Overs.',
    facts: { balls_per_side: 6, max_wickets: 2 },
  },
  {
    id: 'test_cricket',
    patterns: [/\bwhat is a test match\b/i, /\btest cricket\b/i],
    answer:
      'A Test match is the longest traditional format of international cricket, played between national teams over up to five days with two innings per side and a red ball in most matches.',
    facts: { innings_per_side: 2, scheduled_days: 5 },
  },
  {
    id: 't20_odi',
    patterns: [/\bwhat is (?:a )?t20\b/i, /\bwhat is (?:an )?odi\b/i, /\bone[ -]?day international\b/i],
    answer:
      'T20 is a limited-overs format with 20 overs per side; an ODI (One Day International) has 50 overs per side. Both are decided over a single innings per side, unlike Test cricket.',
    facts: { t20_overs: 20, odi_overs: 50, innings_per_side: 1 },
  },
  {
    id: 'googly',
    patterns: [/\bgoogly\b/i],
    answer:
      'A googly is a leg-spinner\'s delivery that turns in the opposite direction to the normal leg-break, surprising a batter who expects the ball to turn the other way.',
    facts: { bowler_type: 'leg-spinner', turns: 'opposite to leg-break' },
  },
  {
    id: 'yorker',
    patterns: [/\byorker\b/i],
    answer:
      'A yorker is a delivery pitched right at or just short of the batter\'s toes, aiming to hit the base of the stumps and make it hard to score freely.',
    facts: { length: 'base of the stumps' },
  },
  {
    id: 'follow_on',
    patterns: [/\bfollow[ -]?on\b/i],
    answer:
      'The follow-on is a Test cricket rule that can make the team batting second bat again immediately if it trails the first innings by a large margin (200 runs in a five-day Test, 150 in a three-day match).',
    facts: { test_margin_runs: 200, three_day_margin_runs: 150 },
  },
  {
    id: 'boundary_six_four',
    patterns: [/\bwhat is a (?:four|six|boundary)\b/i, /\bdifference between a four and a six\b/i],
    answer:
      'A four is scored when the ball reaches the boundary along the ground (or the batter runs four); a six is scored when the ball clears the boundary without bouncing and is worth six runs.',
    facts: { four_runs: 4, six_runs: 6 },
  },
  {
    id: 'cricket_basics',
    patterns: [/\bwhat is cricket\b/i, /\bhistory of cricket\b/i],
    answer:
      'Cricket is a bat-and-ball game played between two teams of 11. One side bats and tries to score runs while the other bowls and fields; teams take turns batting, and the side with more runs wins. The modern game is played in Test, ODI and T20 formats.',
    facts: { players_per_side: 11, formats: ['Test', 'ODI', 'T20'] },
  },
];

export function findGeneralCricketTopic(question) {
  const text = cleanText(question);
  for (const topic of GENERAL_CRICKET_TOPICS) {
    if (topic.patterns.some((pattern) => pattern.test(text))) return topic;
  }
  return null;
}

function validateQuestion(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new IntelligenceError('Invalid intelligence request body', { status: 400 });
  }
  if (typeof body.question !== 'string') {
    throw new IntelligenceError('question is required', { status: 400 });
  }
  const question = body.question.trim();
  if (question.length === 0) {
    throw new IntelligenceError('question is required', { status: 400 });
  }
  if (question.length > INTELLIGENCE_MAX_LENGTH) {
    throw new IntelligenceError(
      `question must be at most ${INTELLIGENCE_MAX_LENGTH} characters`,
      { status: 400 },
    );
  }
  return question;
}

function nameMentioned(questionLower, name) {
  const needle = lower(name);
  if (needle.length < 3) return false;
  if (questionLower.includes(needle)) return true;
  const words = needle.split(/\s+/).filter((word) => word.length >= 5);
  if (words.length === 0) return false;
  const matched = words.filter((word) =>
    new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(questionLower),
  ).length;
  return matched >= Math.ceil(words.length / 2);
}

function teamAliases(match) {
  const aliases = new Set();
  const teams = parseJson(match?.teams, []);
  for (const team of Array.isArray(teams) ? teams : []) {
    if (typeof team === 'string') aliases.add(team);
    else if (team?.name) aliases.add(team.name);
  }
  for (const name of [match?.team1, match?.team2]) {
    if (name) aliases.add(name);
  }
  const info = parseJson(match?.team_info, []);
  for (const entry of Array.isArray(info) ? info : []) {
    if (entry?.name) aliases.add(entry.name);
    if (entry?.short_name) aliases.add(entry.short_name);
  }
  return [...aliases].filter(Boolean);
}

function findTeamNamesInQuestion(question, matches) {
  const questionLower = lower(question);
  const found = new Set();
  for (const match of matches) {
    for (const alias of teamAliases(match)) {
      if (nameMentioned(questionLower, alias)) found.add(cleanText(alias));
    }
  }
  // Collapse short-name aliases into their canonical team names.
  const canonical = new Map();
  for (const match of matches) {
    const info = parseJson(match?.team_info, []);
    for (const entry of Array.isArray(info) ? info : []) {
      if (entry?.name) {
        canonical.set(lower(entry.name), entry.name);
        if (entry.short_name) canonical.set(lower(entry.short_name), entry.name);
      }
    }
  }
  return [...new Set([...found].map((name) => canonical.get(lower(name)) ?? name))];
}

function findMentionedPlayers(question, players) {
  const questionLower = lower(question);
  const names = (Array.isArray(players) ? players : [])
    .map((player) => cleanText(typeof player === 'string' ? player : player?.name))
    .filter(Boolean)
    .sort((a, b) => b.length - a.length);
  const hits = [];
  for (const name of names) {
    const needle = lower(name);
    if (needle.length < 3) continue;
    const index = questionLower.indexOf(needle);
    if (index === -1) continue;
    if (hits.some((hit) => hit.index <= index && questionLower.indexOf(needle, hit.index) === index && hit.name.toLowerCase().includes(needle))) {
      continue;
    }
    hits.push({ name, index });
  }
  hits.sort((a, b) => a.index - b.index || b.name.length - a.name.length);
  const unique = [];
  for (const hit of hits) {
    if (!unique.some((item) => item.name.toLowerCase() === hit.name.toLowerCase())) {
      unique.push(hit);
    }
  }
  if (unique.length > 0) return unique.map((hit) => hit.name);

  // Unique last-name fallback (e.g. "Kohli's stats").
  const tokens = question.match(/[A-Za-z][A-Za-z.'-]{3,}/g) ?? [];
  const tokenSet = new Set(tokens.map((token) => token.toLowerCase()));
  const candidates = [];
  for (const name of names) {
    const parts = name.split(/\s+/);
    const last = parts.at(-1)?.toLowerCase();
    if (last && last.length >= 4 && tokenSet.has(last)) {
      const matches = names.filter((other) => other.split(/\s+/).at(-1)?.toLowerCase() === last);
      if (matches.length === 1) candidates.push(matches[0]);
    }
  }
  return [...new Set(candidates)];
}

function extractProfileCandidate(question) {
  const patterns = [
    /([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,4})(?:'s|’s)\s+(?:profile|stats|statistics|record|batting|bowling|career)/,
    /(?:profile|stats|statistics|record)\s+(?:of|for|on|about)\s+([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,4})/,
    /(?:how many runs has|how many wickets has|strike rate of|economy of|batting average of|bowling average of)\s+([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,4})/,
    /(?:who is|tell me about)\s+([A-Z][A-Za-z.'-]+(?:\s+[A-Z][A-Za-z.'-]+){0,4})/,
  ];
  for (const pattern of patterns) {
    const match = question.match(pattern);
    if (match?.[1]) {
      const candidate = cleanText(match[1])
        .replace(/\s+(?:stats?|statistics|profile|record|batting|bowling)$/i, '')
        .trim();
      if (candidate && !/^(?:the|a|an|this|that|current|live|match|team|player|who)$/i.test(candidate)) {
        return candidate;
      }
    }
  }
  return null;
}

function extractComparisonCandidates(question) {
  const patterns = [
    /compare\s+(.+?)\s+(?:and|with|vs\.?|versus|to)\s+(.+?)(?:[?.!]|$)/i,
    /comparison\s+(?:of|between)\s+(.+?)\s+(?:and|with|vs\.?|versus)\s+(.+?)(?:[?.!]|$)/i,
    /who\s+is\s+better[,\s]+(.+?)\s+(?:or|vs\.?|versus|and)\s+(.+?)(?:[?.!]|$)/i,
    /(.+?)\s+(?:vs\.?|versus)\s+(.+?)\s+(?:stats?|statistics|comparison|record)(?:[?.!]|$)/i,
  ];
  const clean = (value) =>
    titleCaseWords(
      cleanText(value)
        .replace(/\b(?:cricket|player|stats?|statistics|profile|comparison|record|better|the|as|a|an|in)\b/gi, ' ')
        .replace(/\s+/g, ' '),
    );
  for (const pattern of patterns) {
    const match = question.match(pattern);
    if (match?.[1] && match?.[2]) {
      const a = clean(match[1]);
      const b = clean(match[2]);
      if (a && b) return [a, b];
    }
  }
  return [];
}

function levenshtein(a, b) {
  const left = [...lower(a)];
  const right = [...lower(b)];
  const dp = Array.from({ length: left.length + 1 }, () => new Array(right.length + 1).fill(0));
  for (let i = 0; i <= left.length; i += 1) dp[i][0] = i;
  for (let j = 0; j <= right.length; j += 1) dp[0][j] = j;
  for (let i = 1; i <= left.length; i += 1) {
    for (let j = 1; j <= right.length; j += 1) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (left[i - 1] === right[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[left.length][right.length];
}

function resolvePlayerCandidate(candidate, players) {
  const names = (Array.isArray(players) ? players : [])
    .map((player) => cleanText(typeof player === 'string' ? player : player?.name))
    .filter(Boolean);
  if (!candidate) return { match: null, suggestions: [] };
  const target = lower(candidate);
  const exact = names.find((name) => lower(name) === target);
  if (exact) return { match: exact, suggestions: [exact] };

  const tokenMatch = names.filter((name) => nameMentioned(target, name) || nameMentioned(lower(name), candidate));
  if (tokenMatch.length === 1) return { match: tokenMatch[0], suggestions: tokenMatch };

  const lastMatches = names.filter((name) => lower(name.split(/\s+/).at(-1)) === target);
  if (lastMatches.length === 1) return { match: lastMatches[0], suggestions: lastMatches };

  const ambiguous = [...new Set([...tokenMatch, ...lastMatches])];
  if (ambiguous.length > 1) {
    return {
      match: null,
      suggestions: ambiguous.slice(0, 6),
      ambiguous: true,
    };
  }

  const close = names
    .map((name) => ({ name, distance: levenshtein(candidate, name) }))
    .filter((entry) => entry.distance <= 2 && entry.name.length >= 4)
    .sort((a, b) => a.distance - b.distance)
    .map((entry) => entry.name);
  if (close.length === 1) return { match: close[0], suggestions: close };
  return { match: null, suggestions: close.slice(0, 6) };
}

function extractHistoricalTeamNames(question) {
  const text = cleanText(question);
  const patterns = [
    /\bbetween\s+(.+?)\s+(?:and|versus|vs\.?)\s+(.+?)(?:[?.!]|$)/i,
    /\b(?:for|of)\s+(.+?)\s+(?:and|versus|vs\.?)\s+(.+?)(?:[?.!]|$)/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1] && match?.[2]) {
      const clean = (value) => titleCaseWords(
        cleanText(value)
          .replace(/\b(?:past|previous|earlier|recent|completed|match|matches|results?|head[ -]?to[ -]?head|scorecard|history)\b/gi, '')
          .replace(/\s+/g, ' ')
          .trim(),
      );
      return [clean(match[1]), clean(match[2])].filter(Boolean);
    }
  }
  return [];
}

function resolveTournamentInQuestion(question, tournaments) {
  const questionLower = lower(question);
  const list = Array.isArray(tournaments) ? tournaments : [];
  const exact = list.find(
    (item) =>
      nameMentioned(questionLower, item.name) ||
      (item.series_id && nameMentioned(questionLower, item.series_id)) ||
      nameMentioned(questionLower, item.id),
  );
  if (exact) return exact;
  return null;
}

function resolveExplicitMatchId(body, conversation) {
  const fromBody = cleanText(body?.match_id ?? body?.matchId ?? '');
  if (fromBody) return fromBody;
  const fromConversation = cleanText(conversation?.entities?.match_id ?? '');
  return fromConversation || null;
}

function normalizeUnifiedMatches({ simulatedRows, externalRows }) {
  const simulated = (Array.isArray(simulatedRows) ? simulatedRows : []).map((row) => ({
    id: row.id,
    source: 'simulated',
    provider: 'krikbuzz',
    name: row.name,
    team1: row.team1,
    team2: row.team2,
    status: row.current_status ?? row.status ?? 'live',
    teams: [
      { name: row.team1 },
      { name: row.team2 },
    ],
    team_info: [],
    series_name: 'Krikbuzz Demo Series',
    series_id: null,
    match_type: row.match_type ?? 'T20',
    venue: '',
    date: null,
    start_time: null,
    provider_status: '',
    score: [],
    updated_at: toIso(row.updated_at),
    row,
  }));
  const external = (Array.isArray(externalRows) ? externalRows : []).map((row) => {
    const teams = parseJson(row.teams, []);
    const list = Array.isArray(teams) ? teams : [];
    const teamName = (team) => (typeof team === 'string' ? team : team?.name ?? '');
    return {
      id: row.id,
      source: 'external',
      provider: row.provider,
      name: row.name,
      team1: teamName(list[0]),
      team2: teamName(list[1]),
      status: row.status,
      teams: list,
      team_info: parseJson(row.team_info, []),
      series_name: row.series_name ?? null,
      series_id: row.series_id ?? null,
      match_type: row.match_type ?? null,
      venue: row.venue ?? '',
      date: row.match_date ?? null,
      start_time: toIso(row.start_time),
      provider_status: row.provider_status ?? '',
      score: parseJson(row.score, []),
      updated_at: toIso(row.last_provider_sync_at ?? row.updated_at),
      row,
    };
  });
  return [...simulated, ...external];
}

function matchLabel(match) {
  return match.name || [match.team1, match.team2].filter(Boolean).join(' vs ') || match.id;
}

function freshnessFor({ sources, now, dataAsOf }) {
  const retrievedAt = (now instanceof Date ? now : new Date(now)).toISOString();
  const dataAsOfIso = toIso(dataAsOf);
  const ageSeconds = dataAsOfIso
    ? Math.max(0, Math.round((new Date(retrievedAt).getTime() - new Date(dataAsOfIso).getTime()) / 1000))
    : null;
  return {
    retrieved_at: retrievedAt,
    data_as_of: dataAsOfIso,
    age_seconds: ageSeconds,
    sources: sources.map((source) => ({
      type: source.type,
      provider: source.provider ?? null,
      label: source.label ?? null,
      data_as_of: source.data_as_of ?? null,
      official: source.official ?? false,
    })),
  };
}

function buildSimulatedScorecardFacts(snapshot) {
  const scorecard = snapshot?.scorecard ?? null;
  if (!scorecard) return null;
  return {
    runs: scorecard.runs ?? 0,
    wickets: scorecard.wickets ?? 0,
    legal_balls: scorecard.legal_balls ?? 0,
    overs: scorecard.overs ?? oversFromBalls(scorecard.legal_balls),
    run_rate: scorecard.run_rate ?? null,
    extras: scorecard.extras ?? null,
    powerplay: scorecard.powerplay ?? null,
    fall_of_wickets: Array.isArray(scorecard.fall_of_wickets) ? scorecard.fall_of_wickets : [],
    partnerships: Array.isArray(scorecard.partnerships) ? scorecard.partnerships : [],
    did_not_bat: Array.isArray(scorecard.did_not_bat) ? scorecard.did_not_bat : [],
    batters: (Array.isArray(scorecard.batters) ? scorecard.batters : []).map((batter) => ({
      name: batter.name,
      runs: batter.runs,
      balls: batter.balls,
      fours: batter.fours,
      sixes: batter.sixes,
      strike_rate: batter.strike_rate,
      is_out: Boolean(batter.is_out),
      dismissal: batter.dismissal ?? '',
    })),
    bowlers: (Array.isArray(scorecard.bowlers) ? scorecard.bowlers : []).map((bowler) => ({
      name: bowler.name,
      overs: bowler.overs,
      runs: bowler.runs,
      wickets: bowler.wickets,
      maidens: bowler.maidens ?? 0,
      economy: bowler.economy,
    })),
    chase: scorecard.chase ?? snapshot?.chase ?? null,
  };
}

function buildMatchVerifiedContext(match, { snapshot = null, innings = [], now = new Date() } = {}) {
  const scorecard = match.source === 'simulated' ? buildSimulatedScorecardFacts(snapshot) : null;
  const score = match.source === 'simulated'
    ? snapshot?.scorecard
      ? [
          {
            team: snapshot.batting_team ?? match.team1,
            inning: `${snapshot.batting_team ?? match.team1} innings`,
            runs: snapshot.scorecard.runs ?? 0,
            wickets: snapshot.scorecard.wickets ?? 0,
            overs: snapshot.scorecard.overs ?? oversFromBalls(snapshot.scorecard.legal_balls),
            legal_balls: snapshot.scorecard.legal_balls ?? 0,
            run_rate: snapshot.scorecard.run_rate ?? null,
          },
        ]
      : []
    : (Array.isArray(match.score) ? match.score : []).map((entry) => ({
        team: entry.team ?? entry.inning ?? '',
        inning: entry.inning ?? '',
        runs: Number(entry.runs ?? entry.r ?? 0) || 0,
        wickets: Math.min(10, Number(entry.wickets ?? entry.w ?? 0) || 0),
        overs: entry.overs ?? entry.o ?? '0',
        legal_balls: Number.isFinite(Number(entry.legal_balls)) ? Number(entry.legal_balls) : null,
        run_rate: entry.run_rate ?? null,
      }));

  const facts = {
    id: match.id,
    match_id: match.id,
    source: match.source,
    provider: match.provider ?? null,
    name: match.name,
    teams: [match.team1, match.team2].filter(Boolean),
    status: match.status,
    match_type: match.match_type ?? null,
    series_name: match.series_name ?? null,
    venue: match.venue ?? '',
    date: match.date ?? null,
    start_time: match.start_time ?? null,
    provider_status: match.provider_status ?? '',
    score,
    innings_summary: Array.isArray(innings) ? innings : [],
    scorecard_available: match.source === 'simulated' ? Boolean(scorecard) : Boolean(match.row?.scorecard),
    commentary_available: match.source === 'external' ? Boolean(match.row?.commentary_available) : true,
    last_updated: match.updated_at ?? null,
  };

  if (match.source === 'simulated' && snapshot) {
    facts.batting_team = snapshot.batting_team ?? null;
    facts.bowling_team = snapshot.bowling_team ?? null;
    facts.striker = snapshot.striker ?? null;
    facts.non_striker = snapshot.non_striker ?? null;
    facts.current_bowler = snapshot.current_bowler ?? null;
    facts.current_over = snapshot.this_over ?? [];
    facts.chase = snapshot.chase ?? null;
    facts.scorecard = scorecard;
  }

  if (match.source === 'external' && match.row?.scorecard) {
    const scorecardData = parseJson(match.row.scorecard, null);
    const inningsList = Array.isArray(scorecardData?.innings) ? scorecardData.innings : [];
    facts.scorecard = {
      innings: inningsList.map((inningsRow) => ({
        inning: inningsRow.inning ?? '',
        batting: (Array.isArray(inningsRow.batting) ? inningsRow.batting : []).map((entry) => ({
          name: entry.name,
          runs: entry.runs,
          balls: entry.balls,
          fours: entry.fours,
          sixes: entry.sixes,
          strike_rate: entry.strike_rate,
          dismissal: entry.dismissal ?? entry.how_out ?? '',
        })),
        bowling: (Array.isArray(inningsRow.bowling) ? inningsRow.bowling : []).map((entry) => ({
          name: entry.name,
          overs: entry.overs,
          runs: entry.runs,
          wickets: entry.wickets,
          economy: entry.economy,
        })),
      })),
    };
  }

  const sources = [
    {
      type: match.source === 'simulated' ? 'simulated_match_database' : 'external_match_database',
      provider: match.provider ?? null,
      label: match.source === 'simulated' ? 'Krikbuzz simulated match data' : `${match.provider ?? 'Provider'} stored match data`,
      match_id: match.id,
      data_as_of: match.updated_at ?? null,
      official: false,
    },
  ];

  return {
    context: facts,
    sources,
    dataAsOf: match.updated_at ?? null,
  };
}

function deterministicMatchAnswer(facts, question) {
  const questionLower = lower(question);
  const parts = [];
  const scoreEntries = Array.isArray(facts.score) ? facts.score : [];
  const scoreText = scoreEntries.map(scoreLine).filter(Boolean).join('; ');

  if (facts.status === 'upcoming') {
    parts.push(`${facts.name} is upcoming`);
    if (facts.match_type) parts.push(`(${String(facts.match_type).toUpperCase()})`);
    if (facts.series_name) parts.push(`in ${facts.series_name}`);
    if (facts.venue) parts.push(`at ${facts.venue}`);
    if (facts.start_time) parts.push(`starting ${facts.start_time}`);
    else if (facts.date) parts.push(`scheduled for ${facts.date}`);
    let answer = `${parts.join(' ').replace(/\s+\(/g, ' (').replace(/\s+\./g, '.')}.`;
    answer += ' No score has been recorded yet.';
    return answer;
  }

  if (facts.source === 'simulated' && facts.status === 'live' && facts.batting_team) {
    const currentScore = scoreEntries[0];
    const scorePhrase = currentScore
      ? `${facts.batting_team} are ${currentScore.runs}/${currentScore.wickets} after ${currentScore.overs} overs`
      : `${facts.batting_team} have not scored yet`;
    const chunks = [scorePhrase];
    if (currentScore?.run_rate !== null && currentScore?.run_rate !== undefined) {
      chunks.push(`(run rate ${Number(currentScore.run_rate).toFixed(2)})`);
    }
    if (facts.chase?.target) {
      chunks.push(
        `chasing ${facts.chase.target}, needing ${facts.chase.runs_needed} more run${facts.chase.runs_needed === 1 ? '' : 's'} from ${facts.chase.balls_left} ball${facts.chase.balls_left === 1 ? '' : 's'}`,
      );
    }
    let answer = `${chunks.join(' ')}.`;
    if (facts.striker || facts.non_striker) {
      const batters = [facts.striker, facts.non_striker].filter(Boolean);
      answer += ` At the crease: ${batters.join(' and ')}.`;
    }
    if (facts.current_bowler) answer += ` Bowling: ${facts.current_bowler}.`;
    if (/\b(target|chase|need|require)\b/.test(questionLower) && !facts.chase?.target) {
      answer += ' There is no stored chase target for this match right now.';
    }
    if (/\bwho is batting|striker|crease\b/.test(questionLower) && !(facts.striker || facts.non_striker)) {
      answer += ' The stored data does not identify the current batters.';
    }
    return answer;
  }

  if (facts.source === 'simulated' && facts.status === 'completed') {
    const scores = Array.isArray(facts.innings_summary) && facts.innings_summary.length > 0
      ? facts.innings_summary.map(scoreLine).join('; ')
      : scoreText;
    return `${facts.name} is completed. Stored final scores: ${scores || 'not available in the stored summary'}.`;
  }

  if (facts.source === 'external') {
    const chunks = [];
    chunks.push(`${facts.name} — ${facts.status}`);
    if (facts.provider_status) chunks.push(`(${facts.provider_status})`);
    let answer = chunks.join(' ');
    if (scoreText) answer += `. Score: ${scoreText}`;
    else if (facts.status !== 'upcoming') answer += '. No score has been stored yet';
    if (facts.series_name) answer += `. Series: ${facts.series_name}`;
    if (facts.venue) answer += `. Venue: ${facts.venue}`;
    answer += '.';
    if (/\bwho is batting|striker|crease\b/.test(questionLower)) {
      const inningsRows = facts.scorecard?.innings ?? [];
      const latest = inningsRows.at(-1);
      const battingNames = (latest?.batting ?? [])
        .filter((entry) => !entry.dismissal || /not out/i.test(entry.dismissal))
        .map((entry) => entry.name)
        .filter(Boolean);
      if (battingNames.length > 0) {
        answer += ` Stored scorecard lists ${battingNames.slice(-2).join(' and ')} in the latest innings.`;
      } else {
        answer += ' The stored provider scorecard does not identify the current batters.';
      }
    }
    return answer;
  }

  return `${facts.name} — ${facts.status}.${scoreText ? ` Score: ${scoreText}.` : ''}`;
}

function deterministicComparisonAnswer(result) {
  const a = result.player_a;
  const b = result.player_b;
  const rows = Array.isArray(result.comparison) ? result.comparison : [];
  const metricText = (row) => {
    const aValue = row.a === null || row.a === undefined ? 'unavailable' : row.a;
    const bValue = row.b === null || row.b === undefined ? 'unavailable' : row.b;
    return `${row.label}: ${a.name} ${aValue} vs ${b.name} ${bValue}`;
  };
  const preferred = ['matches', 'runs', 'strike_rate', 'wickets', 'economy', 'batting_average'];
  const picked = preferred
    .map((key) => rows.find((row) => row.key === key))
    .filter(Boolean)
    .map(metricText);
  return `${a.name} vs ${b.name} (based only on stored Krikbuzz records): ${picked.join('; ')}.`;
}

function deterministicPlayerAnswer(profile) {
  const parts = [`${profile.name}: ${profile.matches} stored match${profile.matches === 1 ? '' : 'es'} in Krikbuzz records.`];
  if (profile.batting?.innings > 0) {
    const b = profile.batting;
    parts.push(
      `Batting — ${b.innings} innings, ${b.runs} runs, ${b.fours} fours, ${b.sixes} sixes, strike rate ${b.strike_rate ?? 'not available'}${b.average !== null ? `, average ${b.average}` : ''}.`,
    );
  } else {
    parts.push('No stored batting innings are available for this player.');
  }
  if (profile.bowling?.innings > 0) {
    const b = profile.bowling;
    parts.push(
      `Bowling — ${b.innings} innings, ${b.wickets} wickets, economy ${b.economy ?? 'not available'}${b.average !== null ? `, average ${b.average}` : ''}, best ${b.best?.figures ?? 'not available'}.`,
    );
  } else {
    parts.push('No stored bowling innings are available for this player.');
  }
  parts.push('These are aggregated only from stored Krikbuzz data, not official career statistics.');
  return parts.join(' ');
}

function deterministicStandingsAnswer(tournament) {
  const groups = Array.isArray(tournament.groups) ? tournament.groups : [];
  const lines = [];
  for (const group of groups) {
    const rows = Array.isArray(group.standings) ? group.standings.slice(0, 4) : [];
    if (rows.length === 0) continue;
    const label = groups.length > 1 ? `${group.name}: ` : '';
    lines.push(
      `${label}${rows
        .map(
          (row) =>
            `${row.position}. ${row.team} — ${row.played} P, ${row.won} W, ${row.lost} L, ${row.points} pts, NRR ${row.nrr_display}`,
        )
        .join('; ')}`,
    );
  }
  if (lines.length === 0) {
    return `No completed matches are stored for ${tournament.name} yet, so a points table cannot be calculated.`;
  }
  return `${tournament.name} points table (calculated from stored completed matches, not official provider standings): ${lines.join(' | ')}.`;
}

function deterministicFixturesAnswer(tournament) {
  const fixtures = Array.isArray(tournament.fixtures) ? tournament.fixtures : [];
  const knockouts = Array.isArray(tournament.knockouts) ? tournament.knockouts : [];
  const list = fixtures.slice(0, 5);
  if (list.length === 0 && knockouts.length === 0) {
    return `No upcoming fixtures are stored for ${tournament.name} yet.`;
  }
  const format = (match) =>
    `${match.name} (${match.status}${match.date ? `, ${match.date}` : ''}${match.venue ? `, ${match.venue}` : ''})`;
  let answer = '';
  if (list.length > 0) {
    answer += `${tournament.name} stored fixtures: ${list.map(format).join('; ')}.`;
  }
  if (knockouts.length > 0) {
    answer += ` Knockout matches stored: ${knockouts.slice(0, 4).map(format).join('; ')}.`;
  }
  return answer;
}

function deterministicHistoryAnswer({ matches, teams, tournaments }) {
  if (matches.length === 0) {
    if (teams.length > 0) {
      return `There are no completed matches stored involving ${teams.join(' and ')}.`;
    }
    if (tournaments.length > 0) {
      return `I don't have any stored completed match results for ${tournaments.map((item) => item.name).join(', ')} yet.`;
    }
    return "I don't have any stored completed match results yet.";
  }
  const lines = matches.map((match) => {
    const scoreText = (match.scoreLines ?? []).map(scoreLine).filter(Boolean).join(', ');
    const result = match.providerStatus || 'Completed';
    return `${match.name}: ${result}${scoreText ? ` (${scoreText})` : ''}${match.date ? ` [${match.date}]` : ''}`;
  });
  return `Stored historical results: ${lines.join('; ')}.`;
}

function buildLiveMatchesAnswer(matches) {
  if (matches.length === 0) return 'There are no live matches stored right now.';
  return `Live matches stored now: ${matches
    .map((match) => {
      const latest = Array.isArray(match.score) && match.score.length > 0 ? scoreLine(match.score.at(-1)) : '';
      return `${matchLabel(match)}${latest ? ` — ${latest}` : ''}${match.provider_status ? ` (${match.provider_status})` : ''}`;
    })
    .join('; ')}.`;
}

async function loadSimulatedInnings(pool, matchId) {
  if (!pool || typeof pool.query !== 'function') return [];
  try {
    const result = await pool.query(
      `select game_no, innings_number, batting_team, bowling_team, runs, wickets, legal_balls, status
       from innings
       where match_id = $1
       order by game_no desc, innings_number asc
       limit 4`,
      [matchId],
    );
    return result.rows.map((row) => ({
      game_no: row.game_no,
      innings: row.innings_number,
      team: row.batting_team,
      opponent: row.bowling_team,
      runs: row.runs,
      wickets: row.wickets,
      legal_balls: row.legal_balls,
      overs: oversFromBalls(row.legal_balls),
      status: row.status,
    }));
  } catch {
    return [];
  }
}

async function loadExternalInnings(pool, matchId) {
  if (!pool || typeof pool.query !== 'function') return [];
  try {
    const result = await pool.query(
      `select game_no, innings_number, batting_team, bowling_team, runs, wickets, legal_balls, status
       from innings
       where match_id = $1
       order by game_no desc, innings_number asc
       limit 4`,
      [matchId],
    );
    return result.rows.map((row) => ({
      game_no: row.game_no,
      innings: row.innings_number,
      team: row.batting_team,
      opponent: row.bowling_team,
      runs: row.runs,
      wickets: row.wickets,
      legal_balls: row.legal_balls,
      overs: oversFromBalls(row.legal_balls),
      status: row.status,
    }));
  } catch {
    return [];
  }
}

export function createIntelligenceService({
  pool,
  matchesRepository = null,
  externalMatchesRepository = null,
  playersService = null,
  tournamentsService = null,
  externalMatchesService = null,
  aiService = null,
  logger = defaultLogger,
  now = () => new Date(),
} = {}) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('createIntelligenceService requires a database pool');
  }

  async function loadWorld() {
    const [simRows, externalRows, players, tournaments] = await Promise.all([
      typeof matchesRepository?.listMatches === 'function'
        ? matchesRepository.listMatches().catch(() => [])
        : Promise.resolve([]),
      typeof externalMatchesRepository?.listMatches === 'function'
        ? externalMatchesRepository.listMatches().catch(() => [])
        : Promise.resolve([]),
      typeof playersService?.listPlayers === 'function'
        ? playersService.listPlayers({ limit: 100 }).catch(() => [])
        : Promise.resolve([]),
      typeof tournamentsService?.listTournaments === 'function'
        ? tournamentsService.listTournaments().catch(() => [])
        : Promise.resolve([]),
    ]);
    return {
      simRows: simRows ?? [],
      externalRows: externalRows ?? [],
      players: players ?? [],
      tournaments: tournaments ?? [],
      matches: normalizeUnifiedMatches({ simulatedRows: simRows, externalRows }),
    };
  }

  async function loadConversation(userId, conversationId) {
    if (!conversationId) return null;
    try {
      const result = await pool.query(
        `select id, user_id, match_id, entities, turns, created_at, updated_at
         from intelligence_conversations
         where id::text = $1 and user_id::text = $2
         limit 1`,
        [conversationId, userId],
      );
      const row = result.rows[0];
      if (!row) return null;
      return {
        id: row.id,
        user_id: row.user_id,
        match_id: row.match_id,
        entities: parseJson(row.entities, {}) ?? {},
        turns: parseJson(row.turns, []) ?? [],
        created_at: toIso(row.created_at),
        updated_at: toIso(row.updated_at),
      };
    } catch (error) {
      logger.warn('Intelligence conversation load failed', { message: error?.message });
      return null;
    }
  }

  async function saveConversation({ id, userId, matchId, entities, turns }) {
    try {
      await pool.query(
        `insert into intelligence_conversations (id, user_id, match_id, entities, turns)
         values ($1::uuid, $2::uuid, $3, $4::jsonb, $5::jsonb)
         on conflict (id) do update set
           match_id = excluded.match_id,
           entities = excluded.entities,
           turns = excluded.turns,
           updated_at = now()
         where intelligence_conversations.user_id = excluded.user_id`,
        [id, userId, matchId ?? null, JSON.stringify(entities ?? {}), JSON.stringify(turns ?? [])],
      );
    } catch (error) {
      logger.warn('Intelligence conversation save failed', { message: error?.message });
    }
  }

  async function resolveMatch({ body, conversation, world, question, intent }) {
    const explicitId = resolveExplicitMatchId(body, conversation);
    if (explicitId) {
      const found = world.matches.find((match) => String(match.id) === explicitId);
      if (found) return { match: found, candidates: [found] };
      return { match: null, candidates: [], missingId: explicitId };
    }

    const teamNames = findTeamNamesInQuestion(question, world.matches);
    const matchQuestionText = lower(question);
    const named = teamNames.length > 0
      ? world.matches.filter((match) => {
          const teams = [match.team1, match.team2].map(lower).filter(Boolean);
          const aliases = teamAliases(match).map(lower).filter(Boolean);
          return teamNames.some((teamName) => {
            const needle = lower(teamName);
            return (
              teams.some((team) => team === needle || team.includes(needle) || needle.includes(team)) ||
              aliases.includes(needle)
            );
          });
        })
      : [];

    if (named.length > 0) {
      const liveNamed = named.filter((match) => match.status === 'live');
      if (liveNamed.length === 1) return { match: liveNamed[0], candidates: liveNamed };
      if (liveNamed.length > 1) return { match: null, candidates: liveNamed, ambiguous: true };
      const upcomingNamed = named.filter((match) => match.status === 'upcoming');
      if (upcomingNamed.length > 0 && /\b(upcoming|fixture|next|when|where|schedule|start)\b/.test(matchQuestionText)) {
        if (upcomingNamed.length === 1) return { match: upcomingNamed[0], candidates: upcomingNamed };
        return { match: null, candidates: upcomingNamed, ambiguous: true };
      }
      if (named.length === 1) return { match: named[0], candidates: named };
      const liveOrUpcoming = named.filter((match) => match.status !== 'completed');
      if (liveOrUpcoming.length === 1) return { match: liveOrUpcoming[0], candidates: liveOrUpcoming };
      if (liveOrUpcoming.length > 1) return { match: null, candidates: liveOrUpcoming, ambiguous: true };
      return { match: named[0], candidates: named };
    }

    const liveMatches = world.matches.filter((match) => match.status === 'live');
    if (liveMatches.length === 1) return { match: liveMatches[0], candidates: liveMatches };
    if (liveMatches.length > 1) return { match: null, candidates: liveMatches, ambiguous: true };
    const upcomingMatches = world.matches.filter((match) => match.status === 'upcoming');
    if (upcomingMatches.length === 1 && /\b(upcoming|fixture|next|when|where|schedule|start)\b/.test(matchQuestionText)) {
      return { match: upcomingMatches[0], candidates: upcomingMatches };
    }
    if (upcomingMatches.length > 1 && /\b(upcoming|fixture|next|when|where|schedule|start)\b/.test(matchQuestionText)) {
      return { match: null, candidates: upcomingMatches, ambiguous: true };
    }
    if (world.matches.length === 1) return { match: world.matches[0], candidates: world.matches };
    if (world.matches.length === 0) return { match: null, candidates: [], noMatches: true };
    return { match: null, candidates: [], noMatchMentioned: true };
  }

  async function resolveMatchByIdOrObject(candidate, world) {
    if (!candidate) return null;
    const id = typeof candidate === 'string' ? candidate : candidate.id;
    if (!id) return null;
    const found = world.matches.find((match) => String(match.id) === String(id));
    if (found) return found;
    if (typeof candidate === 'object' && candidate.source) {
      return {
        ...candidate,
        team1: candidate.team1 ?? candidate.teams?.[0]?.name ?? candidate.teams?.[0] ?? '',
        team2: candidate.team2 ?? candidate.teams?.[1]?.name ?? candidate.teams?.[1] ?? '',
      };
    }
    return null;
  }

  function pendingCandidateMatches(conversation) {
    const pending = conversation?.entities?.pending;
    if (!pending || pending.kind !== 'match' || !Array.isArray(pending.candidates)) return [];
    return pending.candidates;
  }

  function resolvePendingMatch(question, conversation, world) {
    const candidates = pendingCandidateMatches(conversation);
    if (candidates.length === 0) return null;
    const questionLower = lower(question);
    const direct = candidates.find((candidate) => {
      const labels = [candidate.id, candidate.name, candidate.team1, candidate.team2].filter(Boolean);
      return labels.some((label) => nameMentioned(questionLower, label));
    });
    if (direct) return world.matches.find((match) => match.id === direct.id) ?? direct;
    if (/\b(first|1|one|top)\b/.test(questionLower)) {
      return world.matches.find((match) => match.id === candidates[0].id) ?? candidates[0];
    }
    if (/\b(second|2)\b/.test(questionLower)) {
      return world.matches.find((match) => match.id === candidates[1]?.id) ?? candidates[1] ?? null;
    }
    if (/\b(third|3)\b/.test(questionLower)) {
      return world.matches.find((match) => match.id === candidates[2]?.id) ?? candidates[2] ?? null;
    }
    return null;
  }

  async function retrieveMatchData(match) {
    if (match.source === 'simulated') {
      let snapshot = null;
      if (typeof matchesRepository?.getSnapshot === 'function') {
        try {
          snapshot = await matchesRepository.getSnapshot(match.id);
        } catch (error) {
          logger.warn('Simulated match snapshot read failed', { matchId: match.id, message: error?.message });
        }
      }
      const innings = await loadSimulatedInnings(pool, match.id);
      return {
        snapshot,
        innings: innings.map((row) => ({
          game_no: row.game_no,
          innings: row.innings,
          team: row.team,
          runs: row.runs,
          wickets: row.wickets,
          overs: row.overs,
          status: row.status,
        })),
      };
    }
    const row = match.row ?? (await externalMatchesRepository?.findById?.(match.id));
    if (row) {
      const teamsRaw = parseJson(row.teams, []);
      const teams = Array.isArray(teamsRaw) ? teamsRaw : [];
      return {
        snapshot: null,
        row,
        match: {
          ...match,
          teams,
          team1: teams[0]?.name ?? match.team1,
          team2: teams[1]?.name ?? match.team2,
          score: parseJson(row.score, []),
          provider_status: row.provider_status ?? '',
          updated_at: toIso(row.last_provider_sync_at ?? row.updated_at),
        },
        innings: [],
      };
    }
    return { snapshot: null, innings: [] };
  }

  async function answerQuestion({ userId, body, conversation: providedConversation = null } = {}) {
    if (!userId) throw new IntelligenceError('Authentication is required', { status: 401 });
    const question = validateQuestion(body);
    const nowDate = now();
    const nowIso = (nowDate instanceof Date ? nowDate : new Date(nowDate)).toISOString();

    const requestedConversationId =
      typeof body?.conversation_id === 'string' && body.conversation_id.trim()
        ? body.conversation_id.trim()
        : typeof body?.conversationId === 'string' && body.conversationId.trim()
          ? body.conversationId.trim()
          : null;
    let conversation = providedConversation;
    if (!conversation && requestedConversationId) {
      conversation = await loadConversation(userId, requestedConversationId);
    }
    const conversationId = conversation?.id ?? randomUUID();
    const previousEntities =
      conversation?.entities && typeof conversation.entities === 'object' ? conversation.entities : {};
    const previousTurns = Array.isArray(conversation?.turns) ? conversation.turns : [];

    const world = await loadWorld();
    const detectedIntent = classifyIntelligenceQuestion(question);
    const pendingPending = previousEntities.pending ?? null;

    const response = {
      answer: INTELLIGENCE_REFUSAL,
      conversation_id: conversationId,
      intent: detectedIntent,
      grounded: false,
      needs_clarification: false,
      clarification: null,
      entities: {},
      verified_context: { kind: detectedIntent, data_available: false },
      sources: [],
      freshness: freshnessFor({ sources: [], now: nowIso, dataAsOf: null }),
      model: { used: false, name: null },
      data_available: false,
    };

    const finish = async ({
      answer,
      intent = detectedIntent,
      grounded = false,
      needsClarification = false,
      clarification = null,
      entities = {},
      context = { kind: intent, data_available: false },
      sources = [],
      dataAsOf = null,
      modelUsed = false,
      modelName = null,
      dataAvailable = false,
      options = null,
    }) => {
      const nextEntities = {
        ...previousEntities,
        ...entities,
        pending: needsClarification
          ? {
              kind: entities.pending_kind ?? 'match',
              candidates: entities.pending_candidates ?? [],
            }
          : null,
      };
      delete nextEntities.pending_kind;
      delete nextEntities.pending_candidates;
      if (nextEntities.pending === null) delete nextEntities.pending;
      const finalSources = Array.isArray(sources) ? sources : [];
      const result = {
        ...response,
        answer,
        intent,
        grounded,
        needs_clarification: needsClarification,
        clarification,
        entities: entities.public ?? entities,
        verified_context: context,
        sources: finalSources,
        freshness: freshnessFor({ sources: finalSources, now: nowIso, dataAsOf }),
        model: { used: modelUsed, name: modelName },
        data_available: dataAvailable,
        ...(options ? { options } : {}),
      };
      const turns = [
        ...previousTurns.slice(-18),
        { role: 'user', content: question, at: nowIso },
        {
          role: 'assistant',
          content: answer,
          intent,
          at: nowIso,
          needs_clarification: needsClarification,
          sources: finalSources.map((source) => ({
            type: source.type,
            label: source.label ?? null,
            provider: source.provider ?? null,
          })),
        },
      ].slice(-20);
      await saveConversation({
        id: conversationId,
        userId,
        matchId: nextEntities.match_id ?? null,
        entities: nextEntities,
        turns,
      });
      return result;
    };

    let needsClarifyNoPhrase = false;
    const phrase = async ({ fallback, context, mode = 'data' }) => {
      if (needsClarifyNoPhrase) return { answer: fallback, used: false };
      if (aiService && typeof aiService.phrase === 'function') {
        try {
          const phrased = await aiService.phrase({
            question,
            verifiedContext: context,
            fallbackAnswer: fallback,
            mode,
          });
          if (phrased && typeof phrased.answer === 'string' && phrased.answer.trim()) {
            return { answer: phrased.answer.trim(), used: Boolean(phrased.used) };
          }
        } catch (error) {
          logger.warn('Intelligence phrasing failed; using deterministic answer', {
            intent: detectedIntent,
            message: error?.message,
          });
        }
      }
      return { answer: fallback, used: false };
    };

    // 1. Follow-up resolution from a previous clarification.
    if (pendingPending?.kind === 'match') {
      const resolved = resolvePendingMatch(question, conversation, world);
      if (resolved) {
        const match = await resolveMatchByIdOrObject(resolved, world);
        if (match) {
          const data = await retrieveMatchData(match);
          const built = buildMatchVerifiedContext(data.match ?? match, {
            snapshot: data.snapshot,
            innings: data.innings,
            now: nowIso,
          });
          const fallback = deterministicMatchAnswer(built.context, question);
          const phrased = await phrase({ fallback, context: built.context });
          return finish({
            answer: phrased.answer,
            intent: 'match_info',
            grounded: true,
            entities: {
              match_id: match.id,
              match_source: match.source,
              public: { match_id: match.id, source: match.source },
            },
            context: { kind: 'match', data_available: true, match: built.context },
            sources: built.sources,
            dataAsOf: built.dataAsOf,
            modelUsed: phrased.used,
            modelName: phrased.used ? (aiService?.model ?? 'gemini') : null,
            dataAvailable: true,
          });
        }
      }
    }
    if (pendingPending?.kind === 'player' && Array.isArray(pendingPending.candidates)) {
      const candidates = pendingPending.candidates;
      const mentioned = findMentionedPlayers(question, candidates);
      const resolvedPending = resolvePlayerCandidate(question, candidates);
      const chosen =
        mentioned[0] ??
        resolvedPending.match ??
        (/\b(first|1|one)\b/i.test(question) ? candidates[0] : null);
      if (chosen) {
        const profile = await playersService?.getPlayerProfile?.(chosen);
        if (profile) {
          const fallback = deterministicPlayerAnswer(profile);
          const context = { kind: 'player_profile', data_available: true, player: profile };
          const phrased = await phrase({ fallback, context });
          return finish({
            answer: phrased.answer,
            intent: 'player_profile',
            grounded: true,
            entities: { player: profile.name, public: { player: profile.name } },
            context,
            sources: [
              {
                type: 'stored_player_aggregate',
                provider: profile.provider ?? null,
                label: 'Aggregated from stored Krikbuzz scorecards and deliveries',
                data_as_of: profile.recent_performances?.[0]?.date ?? null,
                official: false,
              },
            ],
            dataAsOf: profile.recent_performances?.[0]?.date ?? null,
            modelUsed: phrased.used,
            modelName: phrased.used ? (aiService?.model ?? 'gemini') : null,
            dataAvailable: true,
          });
        }
      }
    }
    if (pendingPending?.kind === 'tournament' && Array.isArray(pendingPending.candidates)) {
      const questionLower = lower(question);
      const candidates = pendingPending.candidates;
      const chosen =
        candidates.find((candidate) =>
          [candidate.id, candidate.name, candidate.series_id].filter(Boolean).some((label) => nameMentioned(questionLower, label)),
        ) ?? (/\b(first|1|one)\b/i.test(questionLower) ? candidates[0] : null);
      if (chosen && typeof tournamentsService?.getTournament === 'function') {
        const tournament = await tournamentsService.getTournament(chosen.id);
        if (tournament) {
          const fixturesIntent = detectedIntent === 'tournament_fixtures';
          const fallback = fixturesIntent
            ? deterministicFixturesAnswer(tournament)
            : deterministicStandingsAnswer(tournament);
          const context = {
            kind: fixturesIntent ? 'tournament_fixtures' : 'tournament_standings',
            data_available: true,
            tournament: {
              id: tournament.id,
              name: tournament.name,
              source: tournament.source,
              standings_source: tournament.standings_source,
              official: tournament.official,
              groups: tournament.groups,
              fixtures: tournament.fixtures,
              knockouts: tournament.knockouts,
              counts: tournament.counts,
            },
          };
          const phrased = await phrase({ fallback, context });
          return finish({
            answer: phrased.answer,
            intent: fixturesIntent ? 'tournament_fixtures' : 'tournament_standings',
            grounded: true,
            entities: {
              tournament_id: tournament.id,
              tournament_name: tournament.name,
              public: { tournament_id: tournament.id, tournament_name: tournament.name },
            },
            context,
            sources: [
              {
                type: 'stored_tournament_calculation',
                provider: tournament.provider ?? null,
                label: `${tournament.name} — calculated from stored completed matches`,
                data_as_of: tournament.generated_at,
                official: false,
              },
            ],
            dataAsOf: tournament.generated_at,
            modelUsed: phrased.used,
            modelName: phrased.used ? (aiService?.model ?? 'gemini') : null,
            dataAvailable: true,
          });
        }
      }
    }

    // 2. General cricket knowledge (no match data involved).
    if (detectedIntent === 'general_cricket') {
      const topic = findGeneralCricketTopic(question);
      if (topic) {
        const context = {
          kind: 'general_cricket_knowledge',
          data_available: true,
          topic: topic.id,
          verified_facts: topic.facts,
        };
        const phrased = await phrase({
          fallback: topic.answer,
          context,
          mode: 'general',
        });
        return finish({
          answer: phrased.answer,
          intent: 'general_cricket',
          grounded: true,
          entities: { topic: topic.id, public: { topic: topic.id } },
          context,
          sources: [
            {
              type: 'general_cricket_knowledge',
              provider: null,
              label: `Krikbuzz cricket reference: ${topic.id.replace(/_/g, ' ')}`,
              official: false,
            },
          ],
          dataAsOf: null,
          modelUsed: phrased.used,
          modelName: phrased.used ? (aiService?.model ?? 'gemini') : null,
          dataAvailable: true,
        });
      }
      const fallback =
        "I don't have a verified cricket reference entry for that question yet. I can help with cricket rules, formats, terminology, live matches, results, points tables, fixtures and stored player stats.";
      return finish({
        answer: fallback,
        intent: 'general_cricket',
        grounded: false,
        context: { kind: 'general_cricket_knowledge', data_available: false, topic: null },
        sources: [],
        dataAvailable: false,
      });
    }

    // 3. Live matches list.
    if (detectedIntent === 'live_matches') {
      const live = world.matches.filter((match) => match.status === 'live');
      const answer = buildLiveMatchesAnswer(live);
      const context = {
        kind: 'live_matches',
        data_available: live.length > 0,
        matches: live.map((match) => ({
          id: match.id,
          source: match.source,
          provider: match.provider,
          name: match.name,
          teams: [match.team1, match.team2].filter(Boolean),
          status: match.status,
          provider_status: match.provider_status ?? '',
          score: match.score ?? [],
        })),
      };
      return finish({
        answer,
        intent: 'live_matches',
        grounded: live.length > 0,
        entities: { public: {} },
        context,
        sources: live.map((match) => ({
          type: match.source === 'simulated' ? 'simulated_match_database' : 'external_match_database',
          provider: match.provider ?? null,
          label: matchLabel(match),
          match_id: match.id,
          data_as_of: match.updated_at ?? null,
          official: false,
        })),
        dataAsOf: live.map((match) => match.updated_at).filter(Boolean).sort().at(-1) ?? null,
        dataAvailable: live.length > 0,
      });
    }

    // 4. Match info / live match question.
    if (detectedIntent === 'match_info') {
      const pendingMatch = resolvePendingMatch(question, conversation, world);
      const resolved = pendingMatch
        ? { match: pendingMatch, candidates: [pendingMatch] }
        : await resolveMatch({ body, conversation, world, question, intent: detectedIntent });

      if (resolved.match) {
        const data = await retrieveMatchData(resolved.match);
        const contextMatch = data.match ?? resolved.match;
        const built = buildMatchVerifiedContext(contextMatch, {
          snapshot: data.snapshot,
          innings: data.innings,
          now: nowIso,
        });
        const fallback = deterministicMatchAnswer(built.context, question);
        const phrased = await phrase({ fallback, context: built.context });
        return finish({
          answer: phrased.answer,
          intent: 'match_info',
          grounded: true,
          entities: {
            match_id: contextMatch.id,
            match_source: contextMatch.source,
            public: { match_id: contextMatch.id, source: contextMatch.source },
          },
          context: { kind: 'match', data_available: true, match: built.context },
          sources: built.sources,
          dataAsOf: built.dataAsOf,
          modelUsed: phrased.used,
          modelName: phrased.used ? (aiService?.model ?? 'gemini') : null,
          dataAvailable: true,
        });
      }

      if (resolved.missingId) {
        const fallback = `I couldn't find a stored match with id "${resolved.missingId}".`;
        return finish({
          answer: fallback,
          intent: 'match_info',
          grounded: false,
          context: { kind: 'match', data_available: false, reason: 'match_not_found' },
          sources: [],
          dataAvailable: false,
        });
      }
      if (resolved.ambiguous && resolved.candidates.length > 0) {
        const options = resolved.candidates.map((match) => ({
          id: match.id,
          source: match.source,
          label: `${matchLabel(match)} (${match.source})`,
          name: match.name,
          team1: match.team1,
          team2: match.team2,
        }));
        const clarification = `I found more than one matching match. Which match do you mean: ${options
          .map((option, index) => `${index + 1}. ${option.label}`)
          .join('; ')}?`;
        needsClarifyNoPhrase = true;
        return finish({
          answer: clarification,
          intent: 'match_info',
          grounded: false,
          needsClarification: true,
          clarification,
          entities: {
            pending_kind: 'match',
            pending_candidates: options,
            public: {},
          },
          options,
          context: { kind: 'match', data_available: false, reason: 'ambiguous_match', candidates: options },
        });
      }
      if (resolved.noMatches) {
        const fallback = 'There are no matches stored in Krikbuzz yet, so I cannot report a score.';
        return finish({
          answer: fallback,
          intent: 'match_info',
          grounded: false,
          context: { kind: 'match', data_available: false, reason: 'no_matches' },
        });
      }
      if (resolved.noMatchMentioned) {
        const live = world.matches.filter((match) => match.status === 'live');
        if (live.length === 0 && world.matches.length > 0) {
          const fallback =
            'No live match is stored right now. Tell me the team or match name and I can check stored fixtures and results.';
          return finish({
            answer: fallback,
            intent: 'match_info',
            grounded: false,
            context: { kind: 'match', data_available: false, reason: 'no_live_match' },
          });
        }
        const options = world.matches.slice(0, 6).map((match) => ({
          id: match.id,
          source: match.source,
          label: `${matchLabel(match)} (${match.status}, ${match.source})`,
          name: match.name,
          team1: match.team1,
          team2: match.team2,
        }));
        const clarification = `Which match do you mean? I can check: ${options
          .map((option, index) => `${index + 1}. ${option.label}`)
          .join('; ')}.`;
        needsClarifyNoPhrase = true;
        return finish({
          answer: clarification,
          intent: 'match_info',
          grounded: false,
          needsClarification: true,
          clarification,
          entities: { pending_kind: 'match', pending_candidates: options, public: {} },
          options,
          context: { kind: 'match', data_available: false, reason: 'match_not_specified', candidates: options },
        });
      }
    }

    // 5. Historical / head-to-head results from stored completed matches.
    if (detectedIntent === 'match_history') {
      const extractedTeams = extractHistoricalTeamNames(question);
      const teams = extractedTeams.length === 2
        ? extractedTeams
        : findTeamNamesInQuestion(question, world.matches);
      const tournamentMatches = world.tournaments.filter((tournament) => {
        const questionLower = lower(question);
        return (
          nameMentioned(questionLower, tournament.name) ||
          (tournament.series_id && nameMentioned(questionLower, tournament.series_id)) ||
          nameMentioned(questionLower, tournament.id)
        );
      });
      const completed = world.matches
        .filter((match) => match.status === 'completed')
        .filter((match) => {
          if (teams.length === 0) return true;
          const teamLabels = [match.team1, match.team2, ...teamAliases(match)]
            .map(lower)
            .filter(Boolean);
          return teams.every((teamName) => {
            const needle = lower(teamName);
            return teamLabels.some((label) => label === needle || label.includes(needle) || needle.includes(label));
          });
        })
        .filter((match) => {
          if (tournamentMatches.length === 0) return true;
          return tournamentMatches.some(
            (tournament) => lower(tournament.name) === lower(match.series_name ?? '') ||
              (tournament.series_id && tournament.series_id === match.series_id),
          );
        })
        .sort((a, b) => {
          const dateA = new Date(a.start_time ?? a.date ?? a.updated_at ?? 0).getTime() || 0;
          const dateB = new Date(b.start_time ?? b.date ?? b.updated_at ?? 0).getTime() || 0;
          return dateB - dateA;
        })
        .slice(0, 5);

      const enriched = [];
      for (const match of completed) {
        let scoreLines = [];
        if (match.source === 'simulated') {
          const innings = await loadSimulatedInnings(pool, match.id);
          scoreLines = innings.map((row) => ({
            team: row.team,
            runs: row.runs,
            wickets: row.wickets,
            overs: row.overs,
          }));
        } else {
          scoreLines = (Array.isArray(match.score) ? match.score : []).map((entry) => ({
            team: entry.team ?? entry.inning ?? '',
            runs: Number(entry.runs ?? entry.r ?? 0) || 0,
            wickets: Math.min(10, Number(entry.wickets ?? entry.w ?? 0) || 0),
            overs: entry.overs ?? entry.o ?? '0',
          }));
        }
        enriched.push({
          id: match.id,
          source: match.source,
          provider: match.provider ?? null,
          name: match.name,
          teams: [match.team1, match.team2].filter(Boolean),
          status: match.status,
          provider_status: match.provider_status ?? '',
          date: match.date ?? null,
          start_time: match.start_time ?? null,
          series_name: match.series_name ?? null,
          scoreLines,
          data_as_of: match.updated_at ?? null,
        });
      }
      const fallback = deterministicHistoryAnswer({
        matches: enriched.map((match) => ({
          ...match,
          providerStatus: match.provider_status,
        })),
        teams,
        tournaments: tournamentMatches,
      });
      const context = {
        kind: 'match_history',
        data_available: enriched.length > 0,
        filters: { teams, tournament_ids: tournamentMatches.map((item) => item.id) },
        matches: enriched,
      };
      const sources = enriched.map((match) => ({
        type: match.source === 'simulated' ? 'simulated_match_database' : 'external_match_database',
        provider: match.provider,
        label: match.name,
        match_id: match.id,
        data_as_of: match.data_as_of,
        official: false,
      }));
      const dataAsOf = enriched.map((match) => match.data_as_of).filter(Boolean).sort().at(-1) ?? null;
      const phrased = await phrase({ fallback, context });
      return finish({
        answer: phrased.answer,
        intent: 'match_history',
        grounded: enriched.length > 0,
        entities: {
          public: {
            teams,
            ...(tournamentMatches.length > 0 ? { tournament_ids: tournamentMatches.map((item) => item.id) } : {}),
          },
        },
        context,
        sources,
        dataAsOf,
        modelUsed: phrased.used,
        modelName: phrased.used ? (aiService?.model ?? 'gemini') : null,
        dataAvailable: enriched.length > 0,
      });
    }

    // 6. Player profile.
    if (detectedIntent === 'player_profile') {
      const mentioned = findMentionedPlayers(question, world.players);
      const candidate = mentioned[0] ?? extractProfileCandidate(question);
      const resolved = resolvePlayerCandidate(candidate, world.players);
      if (!candidate) {
        const suggestions = world.players.slice(0, 6).map((player) => player.name);
        const clarification = suggestions.length > 0
          ? `Which player do you mean? Stored players include: ${suggestions.join(', ')}.`
          : 'Which player do you mean? No stored player scorecards are available yet.';
        needsClarifyNoPhrase = true;
        return finish({
          answer: clarification,
          intent: 'player_profile',
          needsClarification: true,
          clarification,
          entities: {
            pending_kind: 'player',
            pending_candidates: suggestions,
            public: {},
          },
          options: suggestions,
          context: { kind: 'player_profile', data_available: false, reason: 'player_not_specified' },
        });
      }
      if (resolved.match) {
        const profile = await playersService?.getPlayerProfile?.(resolved.match);
        if (profile) {
          const fallback = deterministicPlayerAnswer(profile);
          const context = { kind: 'player_profile', data_available: true, player: profile };
          const phrased = await phrase({ fallback, context });
          const dataAsOf = profile.recent_performances?.[0]?.date ?? null;
          return finish({
            answer: phrased.answer,
            intent: 'player_profile',
            grounded: true,
            entities: { player: profile.name, public: { player: profile.name } },
            context,
            sources: [
              {
                type: 'stored_player_aggregate',
                provider: null,
                label: 'Aggregated from stored Krikbuzz scorecards and deliveries',
                data_as_of: dataAsOf,
                official: false,
              },
            ],
            dataAsOf,
            modelUsed: phrased.used,
            modelName: phrased.used ? (aiService?.model ?? 'gemini') : null,
            dataAvailable: true,
          });
        }
      }
      if (resolved.ambiguous && resolved.suggestions.length > 0) {
        const clarification = `Which player did you mean: ${resolved.suggestions.join(', ')}?`;
        needsClarifyNoPhrase = true;
        return finish({
          answer: clarification,
          intent: 'player_profile',
          needsClarification: true,
          clarification,
          entities: {
            pending_kind: 'player',
            pending_candidates: resolved.suggestions,
            public: {},
          },
          options: resolved.suggestions,
          context: { kind: 'player_profile', data_available: false, reason: 'ambiguous_player', candidates: resolved.suggestions },
        });
      }
      const suggestionsList = resolved.suggestions ?? [];
      const fallback = suggestionsList.length > 0
        ? `I couldn't find stored scorecard data for "${candidate}". Did you mean ${suggestionsList.join(' or ')}?`
        : `I couldn't find stored scorecard data for "${candidate}".`;
      return finish({
        answer: fallback,
        intent: 'player_profile',
        grounded: false,
        needsClarification: suggestionsList.length > 0,
        clarification: suggestionsList.length > 0 ? fallback : null,
        entities: {
          ...(suggestionsList.length > 0 ? { pending_kind: 'player', pending_candidates: suggestionsList } : {}),
          public: { player: candidate },
        },
        options: suggestionsList.length > 0 ? suggestionsList : null,
        context: {
          kind: 'player_profile',
          data_available: false,
          reason: 'player_not_found',
          player: candidate,
          suggestions: suggestionsList,
        },
        dataAvailable: false,
      });
    }

    // 7. Player comparison.
    if (detectedIntent === 'player_comparison') {
      const mentioned = findMentionedPlayers(question, world.players);
      const fallbackNames = extractComparisonCandidates(question);
      const rawA = mentioned[0] ?? fallbackNames[0] ?? null;
      const rawB = mentioned[1] ?? fallbackNames[1] ?? null;
      if (!rawA || !rawB) {
        const suggestions = world.players.slice(0, 8).map((player) => player.name);
        const clarification = suggestions.length > 0
          ? `Which two players would you like me to compare? Stored players include: ${suggestions.join(', ')}.`
          : 'Which two players would you like me to compare? No stored player scorecards are available yet.';
        needsClarifyNoPhrase = true;
        return finish({
          answer: clarification,
          intent: 'player_comparison',
          needsClarification: true,
          clarification,
          entities: {
            pending_kind: 'player',
            pending_candidates: suggestions,
            public: {},
          },
          options: suggestions,
          context: { kind: 'player_comparison', data_available: false, reason: 'players_not_specified' },
        });
      }
      const resolvedA = resolvePlayerCandidate(rawA, world.players);
      const resolvedB = resolvePlayerCandidate(rawB, world.players);
      const missingCandidates = [];
      if (!resolvedA.match) missingCandidates.push(rawA);
      if (!resolvedB.match) missingCandidates.push(rawB);
      if (missingCandidates.length > 0) {
        const suggestionSet = new Set([...(resolvedA.suggestions ?? []), ...(resolvedB.suggestions ?? [])]);
        const suggestions = [...suggestionSet].slice(0, 6);
        const fallback =
          suggestions.length > 0
            ? `I couldn't find stored scorecard data for ${missingCandidates.map((name) => `"${name}"`).join(' and ')}. Did you mean ${suggestions.join(' or ')}?`
            : `I couldn't find stored scorecard data for ${missingCandidates.map((name) => `"${name}"`).join(' and ')}.`;
        if (suggestions.length > 0) {
          needsClarifyNoPhrase = true;
          return finish({
            answer: fallback,
            intent: 'player_comparison',
            needsClarification: true,
            clarification: fallback,
            entities: {
              pending_kind: 'player',
              pending_candidates: suggestions,
              public: { players: [rawA, rawB], missing: missingCandidates },
            },
            options: suggestions,
            context: {
              kind: 'player_comparison',
              data_available: false,
              reason: 'player_not_found',
              missing: missingCandidates,
              suggestions,
            },
          });
        }
        return finish({
          answer: fallback,
          intent: 'player_comparison',
          grounded: false,
          entities: { public: { players: [rawA, rawB], missing: missingCandidates } },
          context: {
            kind: 'player_comparison',
            data_available: false,
            reason: 'player_not_found',
            missing: missingCandidates,
          },
          dataAvailable: false,
        });
      }
      const comparison = await playersService?.comparePlayers?.(resolvedA.match, resolvedB.match);
      if (!comparison?.available) {
        const fallback = `I couldn't retrieve stored comparison data for ${resolvedA.match} and ${resolvedB.match}.`;
        return finish({
          answer: fallback,
          intent: 'player_comparison',
          grounded: false,
          entities: { public: { players: [resolvedA.match, resolvedB.match] } },
          context: { kind: 'player_comparison', data_available: false, reason: 'comparison_unavailable' },
          dataAvailable: false,
        });
      }
      const fallback = deterministicComparisonAnswer(comparison);
      const context = {
        kind: 'player_comparison',
        data_available: true,
        player_a: comparison.player_a,
        player_b: comparison.player_b,
        comparison: comparison.comparison,
        notes: comparison.notes,
      };
      const phrased = await phrase({ fallback, context });
      const dataAsOf =
        [comparison.player_a?.recent_performances?.[0]?.date, comparison.player_b?.recent_performances?.[0]?.date]
          .filter(Boolean)
          .sort()
          .at(-1) ?? null;
      return finish({
        answer: phrased.answer,
        intent: 'player_comparison',
        grounded: true,
        entities: {
          players: [comparison.player_a.name, comparison.player_b.name],
          public: { players: [comparison.player_a.name, comparison.player_b.name] },
        },
        context,
        sources: [
          {
            type: 'stored_player_aggregate',
            provider: null,
            label: 'Aggregated from stored Krikbuzz scorecards and deliveries',
            data_as_of: dataAsOf,
            official: false,
          },
        ],
        dataAsOf,
        modelUsed: phrased.used,
        modelName: phrased.used ? (aiService?.model ?? 'gemini') : null,
        dataAvailable: true,
      });
    }

    // 8. Tournament standings / points table / fixtures.
    if (
      detectedIntent === 'tournament_standings' ||
      detectedIntent === 'tournament_fixtures'
    ) {
      let tournament = resolveTournamentInQuestion(question, world.tournaments);
      if (!tournament && previousEntities.tournament_id) {
        tournament = world.tournaments.find((item) => item.id === previousEntities.tournament_id) ?? null;
      }
      if (!tournament && world.tournaments.length === 1) tournament = world.tournaments[0];
      if (!tournament && world.tournaments.length > 1) {
        const options = world.tournaments.slice(0, 8).map((item) => ({
          id: item.id,
          name: item.name,
          label: item.name,
          source: item.source,
        }));
        const clarification = `Which tournament do you mean? Stored tournaments: ${options
          .map((option, index) => `${index + 1}. ${option.label}`)
          .join('; ')}.`;
        needsClarifyNoPhrase = true;
        return finish({
          answer: clarification,
          intent: detectedIntent,
          needsClarification: true,
          clarification,
          entities: {
            pending_kind: 'tournament',
            pending_candidates: options,
            public: {},
          },
          options,
          context: { kind: detectedIntent, data_available: false, reason: 'tournament_not_specified', tournaments: options },
        });
      }
      if (!tournament) {
        const fallback =
          detectedIntent === 'tournament_fixtures'
            ? 'No stored tournaments or fixtures are available yet.'
            : 'No stored tournaments or points-table data are available yet.';
        return finish({
          answer: fallback,
          intent: detectedIntent,
          grounded: false,
          context: { kind: detectedIntent, data_available: false, reason: 'no_tournaments' },
          dataAvailable: false,
        });
      }
      const view = typeof tournamentsService?.getTournament === 'function'
        ? await tournamentsService.getTournament(tournament.id)
        : null;
      if (!view) {
        const fallback = `I couldn't retrieve stored tournament data for ${tournament.name}.`;
        return finish({
          answer: fallback,
          intent: detectedIntent,
          grounded: false,
          context: { kind: detectedIntent, data_available: false, reason: 'tournament_unavailable' },
          dataAvailable: false,
        });
      }
      const fixturesIntent = detectedIntent === 'tournament_fixtures';
      const fallback = fixturesIntent
        ? deterministicFixturesAnswer(view)
        : deterministicStandingsAnswer(view);
      const context = {
        kind: detectedIntent,
        data_available: true,
        tournament: {
          id: view.id,
          name: view.name,
          source: view.source,
          provider: view.provider ?? null,
          match_type: view.match_type ?? null,
          standings_source: view.standings_source,
          official: view.official,
          source_note: view.source_note,
          rules: view.rules,
          qualification_places: view.qualification_places,
          groups: view.groups,
          fixtures: view.fixtures,
          completed_matches: view.completed_matches,
          knockouts: view.knockouts,
          counts: view.counts,
          generated_at: view.generated_at,
        },
      };
      const sources = [
        {
          type: 'stored_tournament_calculation',
          provider: view.provider ?? null,
          label: `${view.name} — calculated from stored data`,
          data_as_of: view.generated_at,
          official: false,
        },
      ];
      const hasData = fixturesIntent
        ? view.fixtures.length > 0 || view.knockouts.length > 0
        : view.standings.length > 0;
      const phrased = await phrase({ fallback, context });
      return finish({
        answer: phrased.answer,
        intent: detectedIntent,
        grounded: hasData,
        entities: {
          tournament_id: view.id,
          tournament_name: view.name,
          public: { tournament_id: view.id, tournament_name: view.name },
        },
        context,
        sources,
        dataAsOf: view.generated_at,
        modelUsed: phrased.used,
        modelName: phrased.used ? (aiService?.model ?? 'gemini') : null,
        dataAvailable: hasData,
      });
    }

    // 9. Unsupported: give a helpful scoped response.
    const fallback =
      "I can help with live matches, stored results, points tables, fixtures, stored player stats and general cricket rules. Could you rephrase your cricket question?";
    return finish({
      answer: fallback,
      intent: 'unsupported',
      grounded: false,
      context: { kind: 'unsupported', data_available: false, reason: 'intent_not_detected' },
    });
  }

  async function listConversations(userId, { limit = 20 } = {}) {
    const safeLimit = Number.isInteger(Number(limit)) && Number(limit) > 0 ? Math.min(Number(limit), 50) : 20;
    const result = await pool.query(
      `select id, match_id, entities, turns, created_at, updated_at
       from intelligence_conversations
       where user_id::text = $1
       order by updated_at desc
       limit $2`,
      [userId, safeLimit],
    );
    return result.rows.map((row) => ({
      id: row.id,
      match_id: row.match_id,
      entities: parseJson(row.entities, {}),
      turns: parseJson(row.turns, []),
      created_at: toIso(row.created_at),
      updated_at: toIso(row.updated_at),
    }));
  }

  async function getConversation(userId, conversationId) {
    return loadConversation(userId, conversationId);
  }

  return { answerQuestion, listConversations, getConversation };
}
