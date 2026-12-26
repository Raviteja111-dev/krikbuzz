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
    return 'border-rose-200 bg-rose-100 text-rose-700';
  }
  if (ball.extra_type) {
    return 'border-amber-200 bg-amber-100 text-amber-800';
  }
  if ((ball.batter_runs ?? ball.runs ?? 0) >= 4) {
    return 'border-emerald-200 bg-emerald-100 text-emerald-700';
  }
  if ((ball.batter_runs ?? ball.runs ?? 0) === 0) {
    return 'border-slate-200 bg-slate-100 text-slate-500';
  }
  return 'border-sky-200 bg-sky-100 text-sky-700';
}
