import { formatOversNotation } from '../../utils/format.js';
import { ballChipLabel } from '../../utils/ballDisplay.js';

export function toOverBall(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const runs = Number(raw.total_runs ?? raw.runs ?? 0);
  return {
    seq: raw.seq ?? null,
    innings: Number(raw.innings ?? 1),
    over: Number(raw.over ?? raw.over_number ?? 1),
    ball: Number(raw.ball ?? raw.ball_number ?? 1),
    batter: raw.batter ?? '',
    bowler: raw.bowler ?? '',
    runs: Number.isFinite(runs) ? runs : 0,
    batterRuns: Number(raw.batter_runs ?? 0),
    extras: Number(raw.extra_runs ?? raw.extras ?? 0),
    extraType: raw.extra_type ?? null,
    wicket: Boolean(raw.is_wicket ?? raw.wicket),
  };
}

export function currentOverBalls(match, events = []) {
  const innings = Number(match?.current_innings ?? 1);
  const fromEvents = (Array.isArray(events) ? events : [])
    .filter((event) => event?.type === 'ball' && Number(event.innings ?? 1) === innings)
    .map(toOverBall)
    .filter(Boolean);
  const fromSnapshot = (Array.isArray(match?.this_over) ? match.this_over : [])
    .map(toOverBall)
    .filter(Boolean)
    .filter((ball) => ball.innings === innings);

  const seen = new Set();
  const unique = [];
  for (const ball of [...fromEvents, ...fromSnapshot]) {
    const key = ball.seq != null ? `seq:${ball.seq}` : `auto:${unique.length}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(ball);
  }
  if (unique.length === 0) return [];

  const latestOver = unique.reduce((latest, ball) => Math.max(latest, ball.over || 1), 1);
  return unique
    .filter((ball) => (ball.over || 1) === latestOver)
    .sort((left, right) => (left.seq ?? 0) - (right.seq ?? 0) || left.ball - right.ball);
}

export function overBallHeight(ball) {
  if (ball.wicket) return 0.5;
  if (ball.extraType) return 0.8 + Math.min(ball.runs, 5) * 0.18;
  if (ball.runs >= 6) return 2.35;
  if (ball.runs >= 4) return 1.7;
  if (ball.runs === 0) return 0.35;
  return 0.6 + Math.min(ball.runs, 3) * 0.25;
}

export function overBallColor(ball) {
  if (ball.wicket) return '#fb7185';
  if (ball.extraType) return '#fbbf24';
  if (ball.runs >= 6) return '#a78bfa';
  if (ball.runs >= 4) return '#4ade80';
  if (ball.runs === 0) return '#64748b';
  return '#38bdf8';
}

export function overBallChip(ball) {
  return ballChipLabel({
    is_wicket: ball.wicket,
    extra_type: ball.extraType,
    extra_runs: ball.extras,
    batter_runs: ball.batterRuns,
    runs: ball.runs,
  });
}

export function overBallPosition(ball) {
  return formatOversNotation(ball.over, ball.ball);
}

export function summarizeOver(balls) {
  return balls.reduce(
    (summary, ball) => ({
      deliveries: summary.deliveries + 1,
      runs: summary.runs + ball.runs,
      wickets: summary.wickets + (ball.wicket ? 1 : 0),
    }),
    { deliveries: 0, runs: 0, wickets: 0 },
  );
}

export function encodeBallKey(ball, index) {
  return ball.seq != null ? `ball-${ball.seq}` : `ball-${ball.over}-${ball.ball}-${index}`;
}

const BAR_RADIUS = 8.4;
const MAX_BAR_HEIGHT = 2.35;

export function matchBarPositions(balls) {
  const count = balls.length;
  return balls.map((ball, index) => {
    const progress = count <= 1 ? 0.5 : index / (count - 1);
    const angle = ((-65 + progress * 130) * Math.PI) / 180;
    return {
      key: encodeBallKey(ball, index),
      x: Math.sin(angle) * BAR_RADIUS,
      z: -Math.cos(angle) * BAR_RADIUS - 0.8,
      height: Math.max(0.35, Math.min(MAX_BAR_HEIGHT, overBallHeight(ball))),
      color: overBallColor(ball),
    };
  });
}
