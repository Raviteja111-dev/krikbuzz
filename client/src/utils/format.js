export function formatOversNotation(overNumber, ballNumber) {
  const over = Number(overNumber);
  const ball = Number(ballNumber);
  const normalizedOver = Number.isFinite(over) && over > 0 ? Math.floor(over) - 1 : 0;
  const normalizedBall = Number.isFinite(ball) && ball > 0 ? Math.floor(ball) : 0;
  return `${normalizedOver}.${normalizedBall}`;
}

export function formatInningsOrdinal(innings) {
  return Number(innings) === 2 ? '2nd inn' : '1st inn';
}

export function formatDeliveryPosition(innings, overNumber, ballNumber) {
  return `${formatInningsOrdinal(innings)} · ${formatOversNotation(overNumber, ballNumber)}`;
}

export function formatMatchStatus(status) {
  if (status === 'live') return 'Live';
  if (status === 'upcoming') return 'Upcoming';
  if (status === 'completed') return 'Completed';
  return status ? String(status) : 'Match';
}

export function formatOvers(legalBalls) {
  const balls = Number.isInteger(legalBalls) && legalBalls > 0 ? legalBalls : 0;
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

export function formatChaseEquation(chase) {
  if (!chase) return '';
  const runsNeeded = Math.max(0, Number(chase.runs_needed) || 0);
  const ballsLeft = Math.max(0, Number(chase.balls_left) || 0);
  if (runsNeeded === 0) return 'Target achieved';
  const runLabel = runsNeeded === 1 ? 'run' : 'runs';
  const ballLabel = ballsLeft === 1 ? 'ball' : 'balls';
  return `Need ${runsNeeded} ${runLabel} from ${ballsLeft} ${ballLabel}`;
}

export function formatMatchResult(match) {
  if (!match || match.status !== 'completed') return null;
  const scorecard = match.scorecard ?? {};
  const runs = Number(scorecard.runs) || 0;
  const wickets = Number(scorecard.wickets) || 0;
  const chase = match.chase;
  if (!chase) {
    return `${match.batting_team} finished on ${runs}/${wickets}.`;
  }
  const target = Number(chase.target) || 0;
  if (runs >= target) {
    const wicketsLeft = Math.max(0, 10 - wickets);
    const ballsLeft = Math.max(0, Number(chase.balls_left) || 0);
    const wicketLabel = wicketsLeft === 1 ? 'wicket' : 'wickets';
    const ballLabel = ballsLeft === 1 ? 'ball' : 'balls';
    return `${match.batting_team} won by ${wicketsLeft} ${wicketLabel}${ballsLeft > 0 ? ` with ${ballsLeft} ${ballLabel} left` : ''}`;
  }
  if (runs === target - 1) return 'Match tied';
  const margin = target - 1 - runs;
  return `${match.bowling_team} won by ${margin} ${margin === 1 ? 'run' : 'runs'}`;
}
