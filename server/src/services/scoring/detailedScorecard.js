import { formatOvers, isLegalDelivery, round2 } from './rules.js';

function dismissalText(ball) {
  if (!ball?.is_wicket) return '';
  const bowler = ball.bowler ? ` b ${ball.bowler}` : '';
  switch (ball.wicket_type) {
    case 'bowled':
      return `b ${ball.bowler}`;
    case 'lbw':
      return `lbw b ${ball.bowler}`;
    case 'caught':
      return `c ${ball.fielder ? `${ball.fielder} ` : ''}b ${ball.bowler}`;
    case 'caught_and_bowled':
      return `c & b ${ball.bowler}`;
    case 'stumped':
      return `st b ${ball.bowler}`;
    case 'hit_wicket':
      return `hit wicket${bowler}`;
    case 'run_out':
      return ball.fielder ? `run out (${ball.fielder})` : 'run out';
    default:
      return ball.wicket_type ? String(ball.wicket_type) : 'out';
  }
}

function overLabel(legalBalls) {
  return formatOvers(legalBalls);
}

export function powerplayFromFormat(matchType) {
  const text = String(matchType ?? '').toLowerCase();
  if (/(t10|10\s*over)/.test(text)) return null;
  if (/(t20|20\s*over|ipl)/.test(text)) return 6;
  if (/(odi|one[ -]?day|50\s*over)/.test(text)) return 10;
  return null;
}

export function maxBallsFromFormat(matchType) {
  const text = String(matchType ?? '').toLowerCase();
  if (/(t10|10\s*over)/.test(text)) return 60;
  if (/(t20|20\s*over|ipl)/.test(text)) return 120;
  if (/(odi|one[ -]?day|50\s*over)/.test(text)) return 300;
  return null;
}

/**
 * Builds the detailed scorecard view from stored deliveries without changing the
 * legacy buildScorecard() contract used by existing tests/clients.
 */
export function buildDetailedScorecard({
  innings = null,
  balls = [],
  matchType = null,
  totalBalls = null,
  inningsNumber = 1,
  target = null,
  powerplayOvers,
  battingSquad = null,
} = {}) {
  const safeBalls = Array.isArray(balls) ? balls.filter((ball) => ball && typeof ball === 'object') : [];
  const batterMap = new Map();
  const bowlerMap = new Map();
  const bowlerOverMap = new Map();
  const extras = { wides: 0, no_balls: 0, byes: 0, leg_byes: 0, penalties: 0, total: 0 };
  const fallOfWickets = [];
  const partnerships = [];

  let runningRuns = 0;
  let runningLegalBalls = 0;
  let runningWickets = 0;

  let currentPartnership = null;
  const ensurePartnership = () => {
    if (!currentPartnership) {
      currentPartnership = { runs: 0, balls: 0, batters: new Set(), wicket: 1 };
    }
    return currentPartnership;
  };

  for (const ball of safeBalls) {
    const batterName = ball.batter ?? 'Unknown';
    const bowlerName = ball.bowler ?? 'Unknown';
    const batterRuns = Number(ball.batter_runs) || 0;
    const extraRuns = Number(ball.extra_runs) || 0;
    const totalRuns = Number.isFinite(Number(ball.total_runs))
      ? Number(ball.total_runs)
      : batterRuns + extraRuns;
    const legal = ball.is_legal ?? isLegalDelivery(ball.extra_type);

    if (ball.extra_type === 'wide') extras.wides += extraRuns;
    else if (ball.extra_type === 'no_ball') extras.no_balls += extraRuns;
    else if (ball.extra_type === 'bye') extras.byes += extraRuns;
    else if (ball.extra_type === 'leg_bye') extras.leg_byes += extraRuns;
    else if (ball.extra_type === 'penalty') extras.penalties += extraRuns;
    extras.total = extras.wides + extras.no_balls + extras.byes + extras.leg_byes + extras.penalties;

    const batter = batterMap.get(batterName) ?? {
      name: batterName,
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      is_out: false,
      dismissal: '',
      dismissal_bowler: null,
      dismissal_type: null,
    };
    if (ball.extra_type !== 'wide') batter.balls += 1;
    batter.runs += batterRuns;
    if (batterRuns === 4) batter.fours += 1;
    if (batterRuns === 6) batter.sixes += 1;
    if (ball.is_wicket) {
      batter.is_out = true;
      batter.dismissal = dismissalText(ball);
      batter.dismissal_bowler = ball.wicket_type === 'run_out' ? null : bowlerName;
      batter.dismissal_type = ball.wicket_type ?? 'out';
    }
    batterMap.set(batterName, batter);

    const bowler = bowlerMap.get(bowlerName) ?? {
      name: bowlerName,
      balls: 0,
      runs: 0,
      wickets: 0,
      maidens: 0,
      wides: 0,
      no_balls: 0,
      dot_balls: 0,
    };
    if (legal) bowler.balls += 1;
    const concededExtras =
      ball.extra_type === 'wide' || ball.extra_type === 'no_ball' ? extraRuns : 0;
    const conceded = batterRuns + concededExtras;
    bowler.runs += conceded;
    if (ball.extra_type === 'wide') bowler.wides += extraRuns;
    if (ball.extra_type === 'no_ball') bowler.no_balls += extraRuns;
    if (ball.is_wicket && ball.wicket_type !== 'run_out') bowler.wickets += 1;
    if (legal && conceded === 0) bowler.dot_balls += 1;
    bowlerMap.set(bowlerName, bowler);

    const overKey = `${ball.over_number ?? Math.floor(runningLegalBalls / 6) + 1}|${bowlerName}`;
    const overBucket = bowlerOverMap.get(overKey) ?? { legalBalls: 0, conceded: 0 };
    if (legal) overBucket.legalBalls += 1;
    overBucket.conceded += conceded;
    bowlerOverMap.set(overKey, overBucket);

    runningRuns += totalRuns;
    if (legal) runningLegalBalls += 1;

    const partnership = ensurePartnership();
    partnership.runs += totalRuns;
    if (legal) partnership.balls += 1;
    partnership.batters.add(batterName);
    if (ball.non_striker) partnership.batters.add(String(ball.non_striker));
    if (ball.is_wicket) {
      const wicketBatterName = ball.batter ?? 'Unknown';
      const wicketDismissal = dismissalText(ball);
      currentPartnership.wicket = runningWickets + 1;
      currentPartnership.batter_out = wicketBatterName;
      currentPartnership.dismissal = wicketDismissal;
      partnerships.push({
        wicket: currentPartnership.wicket,
        runs: currentPartnership.runs,
        balls: currentPartnership.balls,
        batters: [...currentPartnership.batters],
        batter_out: currentPartnership.batter_out,
        dismissal: currentPartnership.dismissal,
        unbroken: false,
      });
      currentPartnership = null;
      runningWickets += 1;
      fallOfWickets.push({
        wicket: runningWickets,
        runs: runningRuns,
        over: overLabel(runningLegalBalls),
        legal_balls: runningLegalBalls,
        batter: wicketBatterName,
        dismissal: wicketDismissal,
        wicket_type: ball.wicket_type ?? null,
        bowler: ball.wicket_type === 'run_out' ? null : bowlerName,
        ...(ball.fielder ? { fielder: String(ball.fielder) } : {}),
      });
    }
  }

  if (currentPartnership && (currentPartnership.runs > 0 || currentPartnership.balls > 0 || safeBalls.length > 0)) {
    partnerships.push({
      wicket: runningWickets + 1,
      runs: currentPartnership.runs,
      balls: currentPartnership.balls,
      batters: [...currentPartnership.batters],
      batter_out: null,
      dismissal: null,
      unbroken: true,
    });
  }

  for (const [key, bucket] of bowlerOverMap) {
    if (bucket.legalBalls >= 6 && bucket.conceded === 0) {
      const name = key.split('|').slice(1).join('|');
      const bowler = bowlerMap.get(name);
      if (bowler) bowler.maidens += 1;
    }
  }

  const runs = innings?.runs ?? runningRuns;
  const wickets = innings?.wickets ?? runningWickets;
  const legalBalls = innings?.legal_balls ?? runningLegalBalls;
  const ppOvers =
    powerplayOvers === undefined ? powerplayFromFormat(matchType) : powerplayOvers;
  let powerplay = null;
  if (ppOvers) {
    const ppBalls = safeBalls.filter((ball) => (ball.over_number ?? 99) <= ppOvers);
    const ppRuns = ppBalls.reduce(
      (sum, ball) => sum + (Number(ball.total_runs) || (Number(ball.batter_runs) || 0) + (Number(ball.extra_runs) || 0)),
      0,
    );
    const ppWickets = ppBalls.filter((ball) => ball.is_wicket).length;
    const ppLegal = ppBalls.filter((ball) => ball.is_legal ?? isLegalDelivery(ball.extra_type)).length;
    powerplay = {
      overs: ppOvers,
      runs: ppRuns,
      wickets: ppWickets,
      legal_balls: ppLegal,
      completed: legalBalls >= ppOvers * 6,
      run_rate: ppLegal > 0 ? round2((ppRuns * 6) / ppLegal) : 0,
    };
  }

  const batters = [...batterMap.values()].map((batter) => ({
    ...batter,
    strike_rate: batter.balls > 0 ? round2((batter.runs * 100) / batter.balls) : 0,
  }));
  const bowlers = [...bowlerMap.values()].map((bowler) => ({
    ...bowler,
    overs: formatOvers(bowler.balls),
    economy: bowler.balls > 0 ? round2((bowler.runs * 6) / bowler.balls) : 0,
  }));

  const derivedTotalBalls =
    totalBalls !== null && totalBalls !== undefined
      ? Number(totalBalls)
      : maxBallsFromFormat(matchType) ?? 120;
  const maxBalls =
    Number.isFinite(derivedTotalBalls) && derivedTotalBalls > 0
      ? derivedTotalBalls
      : maxBallsFromFormat(matchType) ?? 120;
  const ballsRemaining = Math.max(0, maxBalls - legalBalls);
  let chase = null;
  if (Number(inningsNumber) === 2 && target !== null && target !== undefined && Number.isFinite(Number(target))) {
    const targetRuns = Number(target);
    const runsNeeded = Math.max(0, targetRuns - runs);
    chase = {
      target: targetRuns,
      runs_needed: runsNeeded,
      balls_remaining: ballsRemaining,
      required_run_rate: ballsRemaining > 0 ? round2((runsNeeded * 6) / ballsRemaining) : 0,
    };
  }

  const squadNames = Array.isArray(battingSquad)
    ? battingSquad
        .map((player) => (typeof player === 'string' ? player : player?.name))
        .filter((name) => typeof name === 'string' && name.trim())
    : [];
  const didNotBat = squadNames.filter((name) => !batterMap.has(name));

  return {
    runs,
    wickets,
    legal_balls: legalBalls,
    overs: formatOvers(legalBalls),
    run_rate: legalBalls > 0 ? round2((runs * 6) / legalBalls) : 0,
    batters,
    bowlers,
    extras,
    fall_of_wickets: fallOfWickets,
    partnerships,
    powerplay,
    balls_remaining: ballsRemaining,
    overs_remaining: formatOvers(ballsRemaining),
    innings_number: Number(inningsNumber) || 1,
    target: chase?.target ?? null,
    chase,
    did_not_bat: didNotBat,
  };
}

export { powerplayFromFormat as powerplayOversForFormat };
