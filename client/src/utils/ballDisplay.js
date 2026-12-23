export function ballChipLabel(ball) {
  if (ball.is_wicket ?? ball.wicket) return 'W';
  if (ball.extra_type === 'wide') return ball.extra_runs > 1 ? `${ball.extra_runs}wd` : 'wd';
  if (ball.extra_type === 'no_ball') return ball.extra_runs > 1 ? `${ball.extra_runs}nb` : 'nb';
  if (ball.extra_type === 'bye') return `${ball.extra_runs}b`;
  if (ball.extra_type === 'leg_bye') return `${ball.extra_runs}lb`;
  return String(ball.batter_runs ?? ball.runs ?? 0);
}

export function ballChipClass(ball) {
  if (ball.is_wicket ?? ball.wicket) {
    return 'border-rose-500/40 bg-rose-500/15 text-rose-200';
  }
  if (ball.extra_type) {
    return 'border-amber-400/30 bg-amber-400/10 text-amber-200';
  }
  if ((ball.batter_runs ?? ball.runs ?? 0) >= 4) {
    return 'border-pitch-400/40 bg-pitch-400/15 text-pitch-200';
  }
  if ((ball.batter_runs ?? ball.runs ?? 0) === 0) {
    return 'border-white/10 bg-white/5 text-slate-400';
  }
  return 'border-sky-400/25 bg-sky-400/10 text-sky-100';
}
