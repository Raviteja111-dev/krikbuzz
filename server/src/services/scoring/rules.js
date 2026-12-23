export const EXTRA_TYPES = Object.freeze(['wide', 'no_ball', 'bye', 'leg_bye']);

export const WICKET_TYPES = Object.freeze([
  'bowled',
  'caught',
  'lbw',
  'run_out',
  'stumped',
  'caught_and_bowled',
  'hit_wicket',
]);

export const DELIVERY_TEMPLATES = Object.freeze({
  dot: Object.freeze({
    batter_runs: 0,
    extra_type: null,
    extra_runs: 0,
    is_wicket: false,
    wicket_type: null,
  }),
  single: Object.freeze({
    batter_runs: 1,
    extra_type: null,
    extra_runs: 0,
    is_wicket: false,
    wicket_type: null,
  }),
  two: Object.freeze({
    batter_runs: 2,
    extra_type: null,
    extra_runs: 0,
    is_wicket: false,
    wicket_type: null,
  }),
  three: Object.freeze({
    batter_runs: 3,
    extra_type: null,
    extra_runs: 0,
    is_wicket: false,
    wicket_type: null,
  }),
  four: Object.freeze({
    batter_runs: 4,
    extra_type: null,
    extra_runs: 0,
    is_wicket: false,
    wicket_type: null,
  }),
  six: Object.freeze({
    batter_runs: 6,
    extra_type: null,
    extra_runs: 0,
    is_wicket: false,
    wicket_type: null,
  }),
  wide: Object.freeze({
    batter_runs: 0,
    extra_type: 'wide',
    extra_runs: 1,
    is_wicket: false,
    wicket_type: null,
  }),
  no_ball: Object.freeze({
    batter_runs: 0,
    extra_type: 'no_ball',
    extra_runs: 1,
    is_wicket: false,
    wicket_type: null,
  }),
  bye: Object.freeze({
    batter_runs: 0,
    extra_type: 'bye',
    extra_runs: 1,
    is_wicket: false,
    wicket_type: null,
  }),
  leg_bye: Object.freeze({
    batter_runs: 0,
    extra_type: 'leg_bye',
    extra_runs: 1,
    is_wicket: false,
    wicket_type: null,
  }),
  wicket: Object.freeze({
    batter_runs: 0,
    extra_type: null,
    extra_runs: 0,
    is_wicket: true,
    wicket_type: 'bowled',
  }),
  run_out: Object.freeze({
    batter_runs: 0,
    extra_type: null,
    extra_runs: 0,
    is_wicket: true,
    wicket_type: 'run_out',
  }),
});

export const WEIGHTED_DELIVERIES = Object.freeze([
  ['dot', 30],
  ['single', 34],
  ['two', 10],
  ['three', 1],
  ['four', 12],
  ['six', 6],
  ['wide', 2],
  ['no_ball', 1],
  ['bye', 0.7],
  ['leg_bye', 1.3],
  ['wicket', 3.5],
  ['run_out', 0.5],
]);

export class InvalidDeliveryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'InvalidDeliveryError';
    this.status = 422;
    this.expose = true;
  }
}

export function round2(value) {
  return Math.round(value * 100) / 100;
}

export function isLegalDelivery(extraType) {
  return extraType !== 'wide' && extraType !== 'no_ball';
}

export function formatOvers(legalBalls) {
  const balls = Number.isInteger(legalBalls) && legalBalls > 0 ? legalBalls : 0;
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

export function formatOverNotation(overNumber, ballNumber) {
  const over = Number.isInteger(overNumber) && overNumber > 0 ? overNumber : 1;
  const ball = Number.isInteger(ballNumber) && ballNumber > 0 ? ballNumber : 1;
  return `${over - 1}.${ball}`;
}

function squadPlayerNames(squad) {
  if (!Array.isArray(squad)) return [];
  return squad
    .filter((player) => player && typeof player.name === 'string' && player.name.trim())
    .map((player) => player.name);
}

export function deriveBattingState({ squad = [], balls = [] } = {}) {
  const names = squadPlayerNames(squad);
  let striker = names[0] ?? null;
  let nonStriker = names[1] ?? null;
  let nextBatterIndex = 2;
  const used = new Set(names.slice(0, 2));
  const dismissed = new Set();
  let legalBalls = 0;

  const pickIncoming = () => {
    while (nextBatterIndex < names.length) {
      const candidate = names[nextBatterIndex];
      nextBatterIndex += 1;
      if (!used.has(candidate) && !dismissed.has(candidate)) {
        used.add(candidate);
        return candidate;
      }
    }
    return null;
  };

  const swapStrike = () => {
    const previousStriker = striker;
    striker = nonStriker;
    nonStriker = previousStriker;
  };

  for (const ball of Array.isArray(balls) ? balls : []) {
    if (!ball || typeof ball !== 'object') continue;

    if (ball.is_wicket) {
      const out = typeof ball.batter === 'string' ? ball.batter : null;
      if (out) dismissed.add(out);
      const incoming = pickIncoming();
      if (out === nonStriker) {
        nonStriker = incoming;
      } else if (out === striker) {
        striker = incoming;
        if (striker === null && nonStriker && !dismissed.has(nonStriker)) {
          striker = nonStriker;
          nonStriker = null;
        }
      }
    }

    const legal = ball.is_legal ?? isLegalDelivery(ball.extra_type);
    const byeRuns =
      ball.extra_type === 'bye' || ball.extra_type === 'leg_bye'
        ? Number(ball.extra_runs) || 0
        : 0;
    const ran = (Number(ball.batter_runs) || 0) + byeRuns;
    if (ran % 2 === 1) swapStrike();

    if (legal) {
      legalBalls += 1;
      if (legalBalls % 6 === 0) swapStrike();
    }
  }

  return { striker, nonStriker, dismissed, nextBatterIndex, legalBalls };
}

export function selectBowler({ bowlingSquad = [], legalBalls = 0 } = {}) {
  const squad = Array.isArray(bowlingSquad)
    ? bowlingSquad.filter(
        (player) => player && typeof player.name === 'string' && player.name.trim(),
      )
    : [];
  if (squad.length === 0) return null;
  const bowlingCandidates = squad.filter(
    (player) => player.role === 'bowler' || player.role === 'all-rounder',
  );
  const bowlers = bowlingCandidates.length > 0 ? bowlingCandidates : squad;
  const overs = Math.floor(Math.max(0, Number(legalBalls) || 0) / 6);
  return bowlers[overs % bowlers.length].name;
}

export function calculateRunRate(runs, legalBalls) {
  if (!Number.isFinite(runs) || !Number.isFinite(legalBalls) || legalBalls <= 0) return 0;
  return round2((runs * 6) / legalBalls);
}

export function pickWeightedDelivery(rng = Math.random) {
  const total = WEIGHTED_DELIVERIES.reduce((sum, [, weight]) => sum + weight, 0);
  const raw = Number(rng());
  const sample = (Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999) : 0) * total;
  let cumulative = 0;
  for (const [type, weight] of WEIGHTED_DELIVERIES) {
    cumulative += weight;
    if (sample < cumulative) return type;
  }
  return WEIGHTED_DELIVERIES[WEIGHTED_DELIVERIES.length - 1][0];
}

export function createDeliveryInput(type, { batter, bowler, wicketType } = {}) {
  const template = DELIVERY_TEMPLATES[type];
  if (!template) throw new InvalidDeliveryError(`Unknown delivery type: ${type}`);

  return {
    batter,
    bowler,
    ...template,
    ...(wicketType && template.is_wicket ? { wicket_type: wicketType } : {}),
  };
}

export function normalizeDeliveryInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new InvalidDeliveryError('Delivery input must be an object');
  }

  const batter = typeof input.batter === 'string' ? input.batter.trim() : '';
  const bowler = typeof input.bowler === 'string' ? input.bowler.trim() : '';
  if (!batter) throw new InvalidDeliveryError('batter is required');
  if (!bowler) throw new InvalidDeliveryError('bowler is required');
  if (batter.length > 80 || bowler.length > 80) {
    throw new InvalidDeliveryError('batter and bowler names must be 80 characters or fewer');
  }

  const batterRuns = input.batter_runs ?? 0;
  const extraRuns = input.extra_runs ?? 0;
  const extraType = input.extra_type ?? null;
  const isWicket = input.is_wicket ?? false;
  const wicketType = input.wicket_type ?? null;

  if (!Number.isInteger(batterRuns) || batterRuns < 0 || batterRuns > 100) {
    throw new InvalidDeliveryError('batter_runs must be an integer between 0 and 100');
  }
  if (!Number.isInteger(extraRuns) || extraRuns < 0 || extraRuns > 100) {
    throw new InvalidDeliveryError('extra_runs must be an integer between 0 and 100');
  }
  if (extraType !== null && !EXTRA_TYPES.includes(extraType)) {
    throw new InvalidDeliveryError(`extra_type must be one of ${EXTRA_TYPES.join(', ')}`);
  }
  if (typeof isWicket !== 'boolean') {
    throw new InvalidDeliveryError('is_wicket must be a boolean');
  }
  if (isWicket) {
    if (!WICKET_TYPES.includes(wicketType)) {
      throw new InvalidDeliveryError(`wicket_type must be one of ${WICKET_TYPES.join(', ')}`);
    }
  } else if (wicketType !== null) {
    throw new InvalidDeliveryError('wicket_type is only allowed when is_wicket is true');
  }

  if (extraType === 'wide') {
    if (batterRuns !== 0) throw new InvalidDeliveryError('a wide cannot include batter_runs');
    if (extraRuns < 1) throw new InvalidDeliveryError('a wide must include at least 1 extra run');
  } else if (extraType === 'no_ball') {
    if (extraRuns < 1) throw new InvalidDeliveryError('a no-ball must include at least 1 extra run');
  } else if (extraType === 'bye' || extraType === 'leg_bye') {
    if (batterRuns !== 0) {
      throw new InvalidDeliveryError(`${extraType} deliveries cannot include batter_runs`);
    }
    if (extraRuns < 1) {
      throw new InvalidDeliveryError(`${extraType} must include at least 1 extra run`);
    }
  } else if (extraRuns !== 0) {
    throw new InvalidDeliveryError('extra_runs require an extra_type');
  }

  const commentary = typeof input.commentary === 'string' ? input.commentary.trim().slice(0, 500) : '';

  return {
    batter,
    bowler,
    batter_runs: batterRuns,
    extra_type: extraType,
    extra_runs: extraRuns,
    is_wicket: isWicket,
    wicket_type: isWicket ? wicketType : null,
    commentary,
  };
}

export { generateTemplateCommentary } from '../../ai/templateCommentary.service.js';

export function buildScorecard({ innings, balls = [] }) {
  const batterMap = new Map();
  const bowlerMap = new Map();

  for (const ball of balls) {
    const batter = batterMap.get(ball.batter) ?? {
      name: ball.batter,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      is_out: false,
    };
    if (ball.extra_type !== 'wide') batter.balls += 1;
    batter.runs += ball.batter_runs ?? 0;
    if (ball.batter_runs === 4) batter.fours += 1;
    if (ball.batter_runs === 6) batter.sixes += 1;
    if (ball.is_wicket) batter.is_out = true;
    batterMap.set(ball.batter, batter);

    const bowler = bowlerMap.get(ball.bowler) ?? {
      name: ball.bowler,
      balls: 0,
      runs: 0,
      wickets: 0,
    };
    const legal = ball.is_legal ?? isLegalDelivery(ball.extra_type);
    if (legal) bowler.balls += 1;
    const concededExtras = ball.extra_type === 'wide' || ball.extra_type === 'no_ball'
      ? ball.extra_runs ?? 0
      : 0;
    bowler.runs += (ball.batter_runs ?? 0) + concededExtras;
    if (ball.is_wicket && ball.wicket_type !== 'run_out') bowler.wickets += 1;
    bowlerMap.set(ball.bowler, bowler);
  }

  const runs = innings?.runs ?? 0;
  const wickets = innings?.wickets ?? 0;
  const legalBalls = innings?.legal_balls ?? 0;

  return {
    runs,
    wickets,
    legal_balls: legalBalls,
    overs: formatOvers(legalBalls),
    run_rate: calculateRunRate(runs, legalBalls),
    batters: [...batterMap.values()].map((batter) => ({
      ...batter,
      strike_rate: batter.balls > 0 ? round2((batter.runs * 100) / batter.balls) : 0,
    })),
    bowlers: [...bowlerMap.values()].map((bowler) => ({
      ...bowler,
      overs: formatOvers(bowler.balls),
      economy: bowler.balls > 0 ? round2((bowler.runs * 6) / bowler.balls) : 0,
    })),
  };
}

export function bucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

export function pointsForPrediction(predictedBucket, actualRuns) {
  const actualBucket = bucketForRuns(actualRuns);
  if (predictedBucket === actualBucket) return 10;
  if (predictedBucket === '6-10' || actualBucket === '6-10') return 3;
  return 0;
}
