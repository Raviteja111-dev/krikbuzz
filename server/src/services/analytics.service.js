import { logger as defaultLogger } from '../utils/logger.js';
import { round2 } from './scoring/rules.js';

export const ANALYTICS_DISCLAIMER =
  'Win probability is a model estimate calculated from live match data — it is not official.';

function oversToLegalBalls(overs) {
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

export function inferFormat(matchType) {
  const text = String(matchType ?? '').toLowerCase();
  if (!text) return null;
  if (/\bt10\b|10[ -]?over/.test(text)) {
    return {
      key: 't10',
      name: 'T10 (10 overs)',
      max_overs: 10,
      max_balls: 60,
      par_run_rate: 9,
      powerplay_overs: null,
    };
  }
  if (/\bt20\b|20[ -]?over|\bipl\b/.test(text)) {
    return {
      key: 't20',
      name: 'T20 (20 overs)',
      max_overs: 20,
      max_balls: 120,
      par_run_rate: 8,
      powerplay_overs: 6,
    };
  }
  if (/\bodi\b|one[ -]?day|50[ -]?over/.test(text)) {
    return {
      key: 'odi',
      name: 'ODI (50 overs)',
      max_overs: 50,
      max_balls: 300,
      par_run_rate: 5.5,
      powerplay_overs: 10,
    };
  }
  return null;
}

export function parseOverLabel(over) {
  if (over === undefined || over === null) return { over: null, ball: null };
  const text = String(over).trim();
  const match = text.match(/^(\d+)(?:\.(\d+))?$/);
  if (!match) return { over: null, ball: null };
  const overNumber = Number(match[1]);
  const ballNumber = match[2] !== undefined ? Number(match[2]) : null;
  if (!Number.isFinite(overNumber)) return { over: null, ball: null };
  const normalizedOver = text.includes('.') && overNumber === 0 ? 1 : overNumber;
  return {
    over: normalizedOver > 0 ? normalizedOver : null,
    ball: Number.isFinite(ballNumber) ? ballNumber : null,
  };
}

function round4(value) {
  return Math.round(value * 10000) / 10000;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function logistic(value) {
  if (value >= 0) return 1 / (1 + Math.exp(-value));
  const exp = Math.exp(value);
  return exp / (1 + exp);
}

export function computeChaseModel({
  chasingTeam,
  bowlingTeam,
  runs,
  wickets,
  legalBalls,
  target,
  format,
}) {
  if (!format || !format.max_balls || !format.par_run_rate) {
    return {
      available: false,
      reason: 'The match format is not recognised, so the model cannot estimate win probability.',
      model: 'krikbuzz-chase-v1',
      label: 'Model estimate — not official',
    };
  }
  const ballsRemaining = Math.max(0, format.max_balls - legalBalls);
  const runsNeeded = Math.max(0, target - runs);
  const wicketsRemaining = Math.max(0, 10 - wickets);
  if (runsNeeded === 0) {
    return {
      available: true,
      model: 'krikbuzz-chase-v1',
      label: 'Model estimate — not official',
      chasing_team: chasingTeam,
      bowling_team: bowlingTeam,
      probability: { [chasingTeam]: 1, [bowlingTeam]: 0 },
      percent: { [chasingTeam]: 100, [bowlingTeam]: 0 },
      favorite: chasingTeam,
      inputs: {
        runs,
        wickets,
        legal_balls: legalBalls,
        target,
        runs_needed: 0,
        balls_remaining: ballsRemaining,
        required_run_rate: 0,
        current_run_rate: legalBalls > 0 ? round2((runs * 6) / legalBalls) : 0,
      },
      assumptions: [
        `Par scoring rate assumed at ${format.par_run_rate} runs per over for ${format.name}.`,
        'Uses current score, wickets remaining, balls remaining and required run rate only.',
      ],
      formula: 'Target already reached.',
    };
  }
  if (ballsRemaining === 0 || wicketsRemaining === 0) {
    return {
      available: true,
      model: 'krikbuzz-chase-v1',
      label: 'Model estimate — not official',
      chasing_team: chasingTeam,
      bowling_team: bowlingTeam,
      probability: { [chasingTeam]: 0, [bowlingTeam]: 1 },
      percent: { [chasingTeam]: 0, [bowlingTeam]: 100 },
      favorite: bowlingTeam,
      inputs: {
        runs,
        wickets,
        legal_balls: legalBalls,
        target,
        runs_needed: runsNeeded,
        balls_remaining: ballsRemaining,
        required_run_rate: null,
        current_run_rate: legalBalls > 0 ? round2((runs * 6) / legalBalls) : 0,
      },
      assumptions: [
        `Par scoring rate assumed at ${format.par_run_rate} runs per over for ${format.name}.`,
        'Uses current score, wickets remaining, balls remaining and required run rate only.',
      ],
      formula: 'No balls or wickets remaining for the chasing side.',
    };
  }

  const requiredRunRate = (runsNeeded * 6) / ballsRemaining;
  const currentRunRate = legalBalls > 0 ? (runs * 6) / legalBalls : 0;
  const logit = 0.38 * (wicketsRemaining - 4) - 0.5 * (requiredRunRate - format.par_run_rate);
  const chasingProbability = clamp(logistic(logit), 0.02, 0.98);

  return {
    available: true,
    model: 'krikbuzz-chase-v1',
    label: 'Model estimate — not official',
    chasing_team: chasingTeam,
    bowling_team: bowlingTeam,
    probability: {
      [chasingTeam]: round4(chasingProbability),
      [bowlingTeam]: round4(1 - chasingProbability),
    },
    percent: {
      [chasingTeam]: Math.round(chasingProbability * 1000) / 10,
      [bowlingTeam]: Math.round((1 - chasingProbability) * 1000) / 10,
    },
    favorite: chasingProbability >= 0.5 ? chasingTeam : bowlingTeam,
    inputs: {
      runs,
      wickets,
      legal_balls: legalBalls,
      target,
      runs_needed: runsNeeded,
      balls_remaining: ballsRemaining,
      required_run_rate: round2(requiredRunRate),
      current_run_rate: round2(currentRunRate),
    },
    assumptions: [
      `Par scoring rate assumed at ${format.par_run_rate} runs per over for ${format.name}.`,
      'Uses current score, wickets remaining, balls remaining and required run rate only.',
    ],
    formula:
      'probability = logistic(0.38 * (wickets_remaining - 4) - 0.5 * (required_run_rate - par_run_rate)), clamped to 2%–98%.',
  };
}

export function computeFirstInningsModel({ battingTeam, bowlingTeam, runs, wickets, legalBalls, format }) {
  if (!format || !format.max_balls || !format.par_run_rate) {
    return {
      available: false,
      reason: 'The match format is not recognised, so the model cannot estimate win probability.',
      model: 'krikbuzz-first-innings-v1',
      label: 'Model estimate — not official',
    };
  }
  if (legalBalls <= 0 && runs <= 0) {
    return {
      available: false,
      reason: 'Win probability becomes available once the innings has started.',
      model: 'krikbuzz-first-innings-v1',
      label: 'Model estimate — not official',
    };
  }
  const ballsRemaining = Math.max(0, format.max_balls - legalBalls);
  const wicketsRemaining = Math.max(0, 10 - wickets);
  const currentRunRate = legalBalls > 0 ? (runs * 6) / legalBalls : 0;
  const wicketFactor = 0.6 + 0.4 * (wicketsRemaining / 10);
  const projectedScore = runs + ballsRemaining * currentRunRate * wicketFactor;
  const parScore = format.par_run_rate * format.max_overs;
  const logit = (projectedScore - parScore) * 0.06;
  const probability = clamp(logistic(logit), 0.02, 0.98);

  return {
    available: true,
    model: 'krikbuzz-first-innings-v1',
    label: 'Model estimate — not official',
    batting_team: battingTeam,
    bowling_team: bowlingTeam,
    probability: {
      [battingTeam]: round4(probability),
      [bowlingTeam]: round4(1 - probability),
    },
    percent: {
      [battingTeam]: Math.round(probability * 1000) / 10,
      [bowlingTeam]: Math.round((1 - probability) * 1000) / 10,
    },
    favorite: probability >= 0.5 ? battingTeam : bowlingTeam,
    inputs: {
      runs,
      wickets,
      legal_balls: legalBalls,
      balls_remaining: ballsRemaining,
      current_run_rate: round2(currentRunRate),
      projected_score: Math.round(projectedScore * 10) / 10,
      par_score: parScore,
    },
    assumptions: [
      `Par score assumed at ${parScore} (${format.par_run_rate} runs per over for ${format.name}).`,
      'Projection uses the current run rate adjusted for wickets remaining; it is not an official forecast.',
    ],
    formula:
      'projected = runs + balls_remaining * current_run_rate * (0.6 + 0.4 * wickets_remaining / 10); probability = logistic((projected - par_score) * 0.06), clamped to 2%–98%.',
  };
}

/**
 * Builds over-by-over totals from delivery rows (simulator) or commentary rows (external).
 * Deliveries are expected for a single innings.
 */
export function buildOverTimeline(deliveries = [], { partial = false } = {}) {
  const groups = new Map();
  let fallbackLegalBalls = 0;

  for (const delivery of Array.isArray(deliveries) ? deliveries : []) {
    if (!delivery || typeof delivery !== 'object') continue;
    let overNumber = Number.isFinite(Number(delivery.over_number))
      ? Number(delivery.over_number)
      : parseOverLabel(delivery.over).over;
    if (!overNumber) overNumber = Math.floor(fallbackLegalBalls / 6) + 1;
    const runs = Number.isFinite(Number(delivery.total_runs))
      ? Number(delivery.total_runs)
      : Number.isFinite(Number(delivery.runs))
        ? Number(delivery.runs)
        : Number(delivery.batter_runs) || 0;
    const wicket = Boolean(
      delivery.is_wicket ?? delivery.wicket ?? (Number(delivery.wickets) > 0),
    );
    const hasDeliveryFlags = delivery.is_legal !== undefined || delivery.extra_type !== undefined;
    const legal = hasDeliveryFlags
      ? Boolean(
          delivery.is_legal ??
            (delivery.extra_type !== 'wide' && delivery.extra_type !== 'no_ball'),
        )
      : true;
    if (legal) fallbackLegalBalls += 1;

    const bucket = groups.get(overNumber) ?? {
      over: overNumber,
      runs: 0,
      wickets: 0,
      legal_balls: 0,
      deliveries: 0,
    };
    bucket.runs += runs;
    if (wicket) bucket.wickets += 1;
    if (legal) bucket.legal_balls += 1;
    bucket.deliveries += 1;
    groups.set(overNumber, bucket);
  }

  const ordered = [...groups.values()].sort((a, b) => a.over - b.over);
  let cumulativeRuns = 0;
  let cumulativeWickets = 0;
  let cumulativeLegalBalls = 0;
  const timeline = ordered.map((bucket) => {
    cumulativeRuns += bucket.runs;
    cumulativeWickets += bucket.wickets;
    cumulativeLegalBalls += bucket.legal_balls;
    return {
      over: bucket.over,
      runs: bucket.runs,
      wickets: bucket.wickets,
      legal_balls: bucket.legal_balls,
      deliveries: bucket.deliveries,
      cumulative_runs: cumulativeRuns,
      cumulative_wickets: cumulativeWickets,
      cumulative_legal_balls: cumulativeLegalBalls,
      run_rate: cumulativeLegalBalls > 0 ? round2((cumulativeRuns * 6) / cumulativeLegalBalls) : 0,
    };
  });

  return { timeline, partial };
}

function buildMomentumSeries(timeline) {
  const points = [];
  for (let index = 0; index < timeline.length; index += 1) {
    const window = timeline.slice(Math.max(0, index - 2), index + 1);
    const windowRuns = window.reduce((sum, item) => sum + item.runs, 0);
    const windowBalls = window.reduce((sum, item) => sum + item.legal_balls, 0);
    const recentRunRate = windowBalls > 0 ? round2((windowRuns * 6) / windowBalls) : 0;
    const overallRunRate = timeline[index].run_rate;
    const delta = round2(recentRunRate - overallRunRate);
    points.push({
      over: timeline[index].over,
      window_overs: window.length,
      recent_run_rate: recentRunRate,
      overall_run_rate: overallRunRate,
      delta,
      trend: delta > 0.25 ? 'accelerating' : delta < -0.25 ? 'slowing' : 'steady',
    });
  }
  return points;
}

function buildTimelineSections(inningsTimelines) {
  // inningsTimelines: [{ innings, team, timeline, partial }]
  const byInnings = [];
  const momentumByInnings = [];
  for (const entry of inningsTimelines) {
    const points = entry.timeline.map((point) => ({
      over: point.over,
      runs: point.cumulative_runs,
      wickets: point.cumulative_wickets,
      legal_balls: point.cumulative_legal_balls,
      run_rate: point.run_rate,
    }));
    byInnings.push({
      innings: entry.innings,
      team: entry.team,
      available: points.length > 0,
      points,
    });
    const momentum = buildMomentumSeries(entry.timeline);
    momentumByInnings.push({
      innings: entry.innings,
      team: entry.team,
      available: momentum.length > 0,
      points: momentum,
      latest: momentum.at(-1) ?? null,
    });
  }

  const maxOver = Math.max(
    0,
    ...inningsTimelines.flatMap((entry) => entry.timeline.map((point) => point.over)),
  );
  const overByOver = [];
  for (let over = 1; over <= maxOver; over += 1) {
    const innings = inningsTimelines
      .map((entry) => {
        const point = entry.timeline.find((item) => item.over === over);
        if (!point) return null;
        return {
          innings: entry.innings,
          team: entry.team,
          runs: point.runs,
          wickets: point.wickets,
          cumulative_runs: point.cumulative_runs,
          cumulative_wickets: point.cumulative_wickets,
          cumulative_legal_balls: point.cumulative_legal_balls,
          run_rate: point.run_rate,
        };
      })
      .filter(Boolean);
    if (innings.length === 0) continue;
    let runDifference = null;
    if (innings.length >= 2) {
      runDifference = innings[1].runs - innings[0].runs;
    }
    overByOver.push({ over, innings, runs_difference: runDifference });
  }

  const anyTimeline = inningsTimelines.some((entry) => entry.timeline.length > 0);
  const partial = inningsTimelines.some((entry) => entry.partial);
  return {
    run_rate: {
      available: anyTimeline,
      by_innings: byInnings,
      ...(anyTimeline ? {} : { reason: 'Ball-by-ball data is not available for this match.' }),
    },
    momentum: {
      available: anyTimeline,
      by_innings: momentumByInnings,
      latest: momentumByInnings
        .map((entry) => (entry.latest ? { ...entry.latest, team: entry.team, innings: entry.innings } : null))
        .filter(Boolean),
      description:
        'Scoring momentum compares the last three overs run rate with the innings run rate so far. It describes scoring pace, not a prediction.',
      ...(anyTimeline ? {} : { reason: 'Ball-by-ball data is not available for this match.' }),
    },
    over_by_over: {
      available: anyTimeline,
      partial,
      overs: overByOver,
      ...(anyTimeline ? {} : { reason: 'Ball-by-ball data is not available for this match.' }),
    },
    partial,
  };
}

function blankSections(reason, partial = false) {
  return {
    run_rate: { available: false, by_innings: [], reason },
    momentum: { available: false, by_innings: [], latest: [], reason },
    over_by_over: { available: false, partial, overs: [], reason },
    partial,
  };
}

function notesFor(format) {
  return [
    ANALYTICS_DISCLAIMER,
    'Run-rate progression, over-by-over comparison and momentum use only the stored deliveries or provider commentary available to Krikbuzz.',
    ...(format
      ? [`Format assumptions: ${format.name}, par rate ${format.par_run_rate} runs per over.`]
      : []),
  ];
}

export function buildSimulatorAnalytics({
  match,
  gameNo = null,
  innings = [],
  ballsByInnings = new Map(),
  now = new Date(),
}) {
  const format = inferFormat(match?.match_type ?? 'T20') ?? inferFormat('T20');
  const generatedAt = (now instanceof Date ? now : new Date(now)).toISOString();
  const base = {
    available: true,
    source: 'simulated',
    match_id: match.id,
    game_no: gameNo,
    generated_at: generatedAt,
    format,
    notes: notesFor(format),
    data_quality: {
      ball_by_ball: false,
      score_available: false,
      partial: false,
    },
  };

  if (!Array.isArray(innings) || innings.length === 0) {
    return {
      ...base,
      available: false,
      reason: 'No ball-by-ball data has been recorded for this match yet.',
      win_probability: {
        available: false,
        reason: 'Win probability is available once the match has started.',
        label: 'Model estimate — not official',
      },
      ...blankSections('No ball-by-ball data has been recorded for this match yet.'),
    };
  }

  const inningsTimelines = innings.map((inningsRow) => {
    const balls = ballsByInnings.get(inningsRow.innings_number) ?? [];
    const timeline = buildOverTimeline(Array.isArray(balls) ? balls : [], { partial: false }).timeline;
    return {
      innings: inningsRow.innings_number,
      team: inningsRow.batting_team,
      runs: inningsRow.runs,
      wickets: inningsRow.wickets,
      legal_balls: inningsRow.legal_balls,
      timeline,
      partial: false,
    };
  });

  const sections = buildTimelineSections(inningsTimelines);
  const hasBallData = inningsTimelines.some((entry) => entry.timeline.length > 0);
  const current = inningsTimelines.at(-1);
  const first = inningsTimelines[0];

  let winProbability;
  if (match.current_status === 'completed') {
    winProbability = {
      available: false,
      reason: 'Match completed — the result is final, so no live win probability is shown.',
      label: 'Model estimate — not official',
    };
  } else if (match.current_status === 'upcoming') {
    winProbability = {
      available: false,
      reason: 'Win probability becomes available once the match starts.',
      label: 'Model estimate — not official',
    };
  } else if (!hasBallData) {
    winProbability = {
      available: false,
      reason: 'Not enough ball-by-ball data is stored to estimate win probability.',
      label: 'Model estimate — not official',
    };
  } else if (current && current.innings === 2 && first) {
    const target = (Number(first.runs) || 0) + 1;
    winProbability = computeChaseModel({
      chasingTeam: current.team,
      bowlingTeam: first.team,
      runs: Number(current.runs) || 0,
      wickets: Number(current.wickets) || 0,
      legalBalls: Number(current.legal_balls) || 0,
      target,
      format,
    });
  } else if (current) {
    const opponent =
      current.team === match.team1 ? match.team2 : match.team1;
    winProbability = computeFirstInningsModel({
      battingTeam: current.team,
      bowlingTeam: match.bowling_team && match.bowling_team !== current.team ? match.bowling_team : opponent,
      runs: Number(current.runs) || 0,
      wickets: Number(current.wickets) || 0,
      legalBalls: Number(current.legal_balls) || 0,
      format,
    });
  } else {
    winProbability = {
      available: false,
      reason: 'Not enough match data is stored to estimate win probability.',
      label: 'Model estimate — not official',
    };
  }

  return {
    ...base,
    data_quality: {
      ball_by_ball: hasBallData,
      score_available: true,
      partial: false,
      innings_count: innings.length,
    },
    current_innings: current
      ? {
          innings: current.innings,
          batting_team: current.team,
          runs: current.runs,
          wickets: current.wickets,
          overs: current.legal_balls,
        }
      : null,
    win_probability: winProbability,
    ...sections,
  };
}

function resolveScoreTeam(scoreEntry, teamNames) {
  const explicit = String(scoreEntry?.team ?? '').trim();
  if (explicit) {
    const exact = teamNames.find((name) => name.toLowerCase() === explicit.toLowerCase());
    if (exact) return exact;
  }
  const label = `${scoreEntry?.inning ?? ''} ${scoreEntry?.team ?? ''}`.toLowerCase();
  const byLabel = teamNames.find((name) => label.includes(name.toLowerCase()));
  if (byLabel) return byLabel;
  for (const name of teamNames) {
    const words = name.split(/\s+/).filter((word) => word.length >= 4);
    if (words.some((word) => label.includes(word.toLowerCase()))) return name;
  }
  return null;
}

function externalInningsFromScore(row) {
  const teamsRaw = Array.isArray(row.teams) ? row.teams : [];
  const teamNames = teamsRaw
    .map((team) => (typeof team === 'string' ? team : team?.name))
    .filter(Boolean);
  const score = Array.isArray(row.score) ? row.score : [];
  const resolved = score.map((entry, index) => {
    const overs = entry?.overs ?? entry?.o ?? '0';
    const legalBalls = Number.isFinite(Number(entry?.legal_balls))
      ? Number(entry.legal_balls)
      : oversToLegalBalls(overs);
    return {
      order: index + 1,
      team: resolveScoreTeam(entry, teamNames),
      runs: Number(entry?.runs ?? entry?.r) || 0,
      wickets: Math.min(10, Number(entry?.wickets ?? entry?.w) || 0),
      overs,
      legal_balls: legalBalls,
      inning: entry?.inning ?? '',
    };
  });
  return { teamNames, innings: resolved.filter((entry) => entry.team) };
}

function groupExternalCommentary(commentary, innings, teamNames) {
  const deliveries = Array.isArray(commentary) ? commentary : [];
  if (deliveries.length === 0) return null;
  if (innings.length === 0) return null;

  const groups = new Map();
  let emptyCount = 0;
  for (const delivery of deliveries) {
    if (!delivery || typeof delivery !== 'object') continue;
    const labelRaw = String(delivery.inning ?? '').trim();
    const key = labelRaw || '__empty__';
    if (!labelRaw) emptyCount += 1;
    const list = groups.get(key) ?? [];
    list.push(delivery);
    groups.set(key, list);
  }

  const mapped = new Map();
  const unresolved = [];
  for (const [label, list] of groups) {
    if (label === '__empty__') {
      if (innings.length === 1) {
        mapped.set(innings[0].order, list);
      } else if (innings.length > 1) {
        unresolved.push(label);
      }
      continue;
    }
    const lowered = label.toLowerCase();
    let matchedTeam = teamNames.find((name) => lowered.includes(name.toLowerCase()));
    let target = matchedTeam
      ? innings.find((entry) => entry.team === matchedTeam)
      : null;
    if (!target) {
      const numeric = label.match(/(\d+)/);
      if (numeric) {
        const requested = Number(numeric[1]);
        target =
          innings.find((entry) => entry.order === requested) ??
          (requested >= 1 && requested <= innings.length ? innings[requested - 1] : null);
      }
    }
    if (!target) {
      unresolved.push(label);
      continue;
    }
    mapped.set(target.order, [...(mapped.get(target.order) ?? []), ...list]);
  }

  if (mapped.size === 0) return null;
  return {
    byInnings: innings
      .filter((entry) => mapped.has(entry.order))
      .map((entry) => ({
        innings: entry.order,
        team: entry.team,
        deliveries: mapped.get(entry.order),
      })),
    unresolved,
    emptyCount,
  };
}

export function buildExternalAnalytics({
  match,
  scorecard = null,
  commentary = [],
  now = new Date(),
}) {
  const format = inferFormat(match?.match_type);
  const generatedAt = (now instanceof Date ? now : new Date(now)).toISOString();
  const { teamNames, innings } = externalInningsFromScore(match);
  const scorecardInnings = Array.isArray(scorecard?.innings) ? scorecard.innings : [];
  const commentaryCount = Array.isArray(commentary) ? commentary.length : 0;

  const base = {
    available: true,
    source: 'external',
    match_id: match.id,
    provider: match.provider,
    generated_at: generatedAt,
    format,
    notes: notesFor(format),
  };

  if (innings.length === 0) {
    return {
      ...base,
      available: false,
      reason: 'No provider score has been stored for this match yet.',
      data_quality: {
        score_available: false,
        ball_by_ball: false,
        commentary_deliveries: commentaryCount,
        scorecard_available: scorecardInnings.length > 0,
        partial: false,
      },
      win_probability: {
        available: false,
        reason: 'Win probability needs a stored score once the match starts.',
        label: 'Model estimate — not official',
      },
      ...blankSections('No provider score has been stored for this match yet.'),
    };
  }

  const grouped = groupExternalCommentary(commentary, innings, teamNames);
  const inningsTimelines = [];
  let partial = false;
  if (grouped) {
    for (const group of grouped.byInnings) {
      const { timeline } = buildOverTimeline(group.deliveries, { partial: true });
      if (timeline.length === 0) continue;
      partial = true;
      inningsTimelines.push({
        innings: group.innings,
        team: group.team,
        timeline,
        partial: true,
      });
    }
  }
  const sections =
    inningsTimelines.length > 0
      ? buildTimelineSections(inningsTimelines)
      : blankSections(
          'Ball-by-ball data is not available from the provider for this match, so over progressions cannot be shown.',
          false,
        );

  let winProbability;
  if (match.status === 'completed') {
    winProbability = {
      available: false,
      reason: 'Match completed — the result is final, so no live win probability is shown.',
      label: 'Model estimate — not official',
    };
  } else if (match.status === 'upcoming') {
    winProbability = {
      available: false,
      reason: 'Win probability becomes available once the match starts.',
      label: 'Model estimate — not official',
    };
  } else if (!format) {
    winProbability = {
      available: false,
      reason: 'The match format is not recognised, so the model cannot estimate win probability.',
      label: 'Model estimate — not official',
    };
  } else if (innings.length >= 2) {
    const first = innings[0];
    const second = innings[1];
    winProbability = computeChaseModel({
      chasingTeam: second.team,
      bowlingTeam: first.team,
      runs: second.runs,
      wickets: second.wickets,
      legalBalls: second.legal_balls,
      target: first.runs + 1,
      format,
    });
  } else {
    const first = innings[0];
    const otherTeam = teamNames.find((name) => name !== first.team) ?? 'Opponent';
    if (first.legal_balls <= 0 && first.runs <= 0) {
      winProbability = {
        available: false,
        reason: 'Win probability becomes available once the innings has started.',
        label: 'Model estimate — not official',
      };
    } else {
      winProbability = computeFirstInningsModel({
        battingTeam: first.team,
        bowlingTeam: otherTeam,
        runs: first.runs,
        wickets: first.wickets,
        legalBalls: first.legal_balls,
        format,
      });
    }
  }

  return {
    ...base,
    data_quality: {
      score_available: true,
      ball_by_ball: inningsTimelines.length > 0,
      commentary_deliveries: commentaryCount,
      scorecard_available: scorecardInnings.length > 0,
      partial,
    },
    innings: innings.map((entry) => ({
      order: entry.order,
      team: entry.team,
      runs: entry.runs,
      wickets: entry.wickets,
      overs: entry.overs,
      legal_balls: entry.legal_balls,
    })),
    win_probability: winProbability,
    ...sections,
  };
}

export function createAnalyticsService({
  pool,
  externalMatchesRepository,
  logger = defaultLogger,
  now = () => new Date(),
} = {}) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('createAnalyticsService requires a database pool');
  }

  async function getSimulatorAnalytics(matchId) {
    if (typeof matchId !== 'string' || matchId.trim() === '') return null;
    const matchResult = await pool.query('select * from matches where id = $1', [matchId]);
    const match = matchResult.rows[0];
    if (!match) return null;
    const gameResult = await pool.query(
      `select * from match_games where match_id = $1
       order by case when status = 'in_progress' then 0 else 1 end, game_no desc
       limit 1`,
      [matchId],
    );
    const game = gameResult.rows[0] ?? null;
    if (!game) {
      return buildSimulatorAnalytics({
        match: { ...match, current_status: match.current_status },
        gameNo: null,
        innings: [],
        ballsByInnings: new Map(),
        now: now(),
      });
    }
    const inningsResult = await pool.query(
      `select * from innings where match_id = $1 and game_no = $2
       order by innings_number asc`,
      [matchId, game.game_no],
    );
    const ballsResult = await pool.query(
      `select * from balls where match_id = $1 and game_no = $2
       order by innings asc, seq asc`,
      [matchId, game.game_no],
    );
    const ballsByInnings = new Map();
    for (const ball of ballsResult.rows) {
      const list = ballsByInnings.get(ball.innings) ?? [];
      list.push(ball);
      ballsByInnings.set(ball.innings, list);
    }
    return buildSimulatorAnalytics({
      match: { ...match, current_status: match.current_status },
      gameNo: game.game_no,
      innings: inningsResult.rows,
      ballsByInnings,
      now: now(),
    });
  }

  async function getExternalAnalytics(matchId) {
    if (!externalMatchesRepository?.findById) return null;
    const row = await externalMatchesRepository.findById(matchId);
    if (!row) return null;
    let scorecard = row.scorecard;
    if (typeof scorecard === 'string') {
      try {
        scorecard = JSON.parse(scorecard);
      } catch {
        scorecard = null;
      }
    }
    let score = row.score;
    if (typeof score === 'string') {
      try {
        score = JSON.parse(score);
      } catch {
        score = [];
      }
    }
    let commentary = row.commentary;
    if (typeof commentary === 'string') {
      try {
        commentary = JSON.parse(commentary);
      } catch {
        commentary = [];
      }
    }
    try {
      return buildExternalAnalytics({
        match: {
          id: row.id,
          provider: row.provider,
          match_type: row.match_type,
          status: row.status,
          name: row.name,
          teams: row.teams,
          score,
        },
        scorecard,
        commentary,
        now: now(),
      });
    } catch (error) {
      logger.warn('External analytics calculation failed', {
        matchId,
        message: error?.message,
      });
      return {
        available: false,
        source: 'external',
        match_id: row.id,
        generated_at: (now() instanceof Date ? now() : new Date(now())).toISOString(),
        reason: 'Analytics could not be calculated from the stored provider data.',
        win_probability: {
          available: false,
          reason: 'Analytics could not be calculated from the stored provider data.',
          label: 'Model estimate — not official',
        },
        ...blankSections('Analytics could not be calculated from the stored provider data.'),
      };
    }
  }

  return { getSimulatorAnalytics, getExternalAnalytics };
}
