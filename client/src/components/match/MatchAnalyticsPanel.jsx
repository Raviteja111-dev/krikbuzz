import { useEffect, useState } from 'react';
import { Activity, BarChart3, Gauge, TrendingUp } from 'lucide-react';
import { getExternalMatchAnalytics, getMatchAnalytics } from '../../services/api.js';

function formatNumber(value, digits = 2) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : '-';
}

function formatPercent(value) {
  const number = Number(value);
  return Number.isFinite(number) ? `${number.toFixed(1)}%` : '-';
}

function RunRateChart({ byInnings }) {
  const entries = (Array.isArray(byInnings) ? byInnings : []).filter(
    (entry) => Array.isArray(entry.points) && entry.points.length > 0,
  );
  if (entries.length === 0) return null;
  const maxOver = Math.max(
    1,
    ...entries.flatMap((entry) => entry.points.map((point) => Number(point.over) || 1)),
  );
  const maxRate = Math.max(
    6,
    ...entries.flatMap((entry) => entry.points.map((point) => Number(point.run_rate) || 0)),
  );
  const width = 320;
  const height = 110;
  const pad = 8;
  const colors = ['#1456a0', '#ff9933', '#138808'];
  const x = (over) => pad + ((Number(over) || 1) / maxOver) * (width - pad * 2);
  const y = (rate) => height - pad - ((Number(rate) || 0) / maxRate) * (height - pad * 2);

  return (
    <div className="mt-3 overflow-x-auto">
      <svg
        role="img"
        aria-label="Run rate progression chart"
        viewBox={`0 0 ${width} ${height}`}
        className="h-32 w-full min-w-[18rem]"
      >
        <line x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} stroke="#cbd5e1" strokeWidth="1" />
        <line x1={pad} y1={pad} x2={pad} y2={height - pad} stroke="#cbd5e1" strokeWidth="1" />
        {entries.map((entry, index) => {
          const points = entry.points
            .map((point) => `${x(point.over).toFixed(1)},${y(point.run_rate).toFixed(1)}`)
            .join(' ');
          return (
            <polyline
              key={`${entry.innings}-${entry.team ?? index}`}
              points={points}
              fill="none"
              stroke={colors[index % colors.length]}
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          );
        })}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {entries.map((entry, index) => {
          const latest = entry.points[entry.points.length - 1];
          return (
            <li key={`legend-${entry.innings}-${index}`} className="flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: colors[index % colors.length] }}
                aria-hidden="true"
              />
              <span className="font-semibold">{entry.team ?? `Innings ${entry.innings}`}</span>
              <span>
                {latest?.over} ov - RR {formatNumber(latest?.run_rate)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function WinProbability({ winProbability }) {
  if (!winProbability || !winProbability.available) {
    return (
      <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-500">
        {winProbability?.reason || 'Win probability is not available for this match.'}
      </p>
    );
  }
  const teamA = winProbability.chasing_team ?? winProbability.batting_team ?? null;
  const teamB = winProbability.bowling_team ?? null;
  const percent = winProbability.percent ?? {};
  const pctA = Number(percent[teamA]);
  const pctB = Number.isFinite(Number(percent[teamB]))
    ? Number(percent[teamB])
    : Number.isFinite(pctA)
      ? Math.max(0, 100 - pctA)
      : null;
  const safeA = Number.isFinite(pctA) ? pctA : 50;
  const safeB = Number.isFinite(pctB) ? pctB : 100 - safeA;

  return (
    <div className="mt-3 space-y-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-xl border border-india-blue/20 bg-india-blue/[0.05] px-3.5 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {teamA ?? 'Team A'}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-india-navy">{formatPercent(safeA)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
            {teamB ?? 'Team B'}
          </p>
          <p className="mt-1 font-mono text-2xl font-bold text-slate-700">{formatPercent(safeB)}</p>
        </div>
      </div>
      <div
        className="flex h-2.5 overflow-hidden rounded-full bg-slate-200"
        role="img"
        aria-label={`Win probability: ${teamA ?? 'Team A'} ${formatPercent(safeA)}, ${teamB ?? 'Team B'} ${formatPercent(safeB)}`}
      >
        <span className="h-full bg-india-blue" style={{ width: `${Math.max(0, Math.min(100, safeA))}%` }} />
        <span className="h-full flex-1 bg-india-saffron" />
      </div>
      <p className="text-xs text-slate-500">
        {winProbability.label || 'Model estimate - not official'}
        {winProbability.favorite ? ` - favourite: ${winProbability.favorite}` : ''}
      </p>
      {winProbability.inputs ? (
        <dl className="grid grid-cols-2 gap-2 text-xs text-slate-600 sm:grid-cols-3">
          {winProbability.inputs.runs_needed !== undefined ? (
            <div className="stat-tile !px-3 !py-2">
              <dt className="text-slate-400">Runs needed</dt>
              <dd className="font-mono font-semibold text-slate-800">{winProbability.inputs.runs_needed}</dd>
            </div>
          ) : null}
          {winProbability.inputs.balls_remaining !== undefined ? (
            <div className="stat-tile !px-3 !py-2">
              <dt className="text-slate-400">Balls remaining</dt>
              <dd className="font-mono font-semibold text-slate-800">{winProbability.inputs.balls_remaining}</dd>
            </div>
          ) : null}
          {winProbability.inputs.required_run_rate !== undefined &&
          winProbability.inputs.required_run_rate !== null ? (
            <div className="stat-tile !px-3 !py-2">
              <dt className="text-slate-400">Required RR</dt>
              <dd className="font-mono font-semibold text-slate-800">
                {formatNumber(winProbability.inputs.required_run_rate)}
              </dd>
            </div>
          ) : null}
          {winProbability.inputs.current_run_rate !== undefined ? (
            <div className="stat-tile !px-3 !py-2">
              <dt className="text-slate-400">Current RR</dt>
              <dd className="font-mono font-semibold text-slate-800">
                {formatNumber(winProbability.inputs.current_run_rate)}
              </dd>
            </div>
          ) : null}
          {winProbability.inputs.projected_score !== undefined ? (
            <div className="stat-tile !px-3 !py-2">
              <dt className="text-slate-400">Projected score</dt>
              <dd className="font-mono font-semibold text-slate-800">
                {winProbability.inputs.projected_score}
              </dd>
            </div>
          ) : null}
        </dl>
      ) : null}
      {Array.isArray(winProbability.assumptions) && winProbability.assumptions.length > 0 ? (
        <details className="text-xs text-slate-500">
          <summary className="cursor-pointer font-semibold text-slate-600">
            Model assumptions and formula
          </summary>
          <ul className="mt-1.5 list-disc space-y-1 pl-4">
            {winProbability.assumptions.map((item) => (
              <li key={item}>{item}</li>
            ))}
            {winProbability.formula ? <li>{winProbability.formula}</li> : null}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

export default function MatchAnalyticsPanel({ source = 'simulated', matchId, refreshKey = null }) {
  const [state, setState] = useState({ status: 'loading', data: null, error: null });

  useEffect(() => {
    if (!matchId) return undefined;
    let cancelled = false;
    const controller = new AbortController();
    setState((previous) => ({
      status: previous.data ? 'ready' : 'loading',
      data: previous.data,
      error: null,
    }));

    const request =
      source === 'external' ? getExternalMatchAnalytics : getMatchAnalytics;
    request(matchId, controller.signal)
      .then((data) => {
        if (cancelled) return;
        setState({ status: 'ready', data, error: null });
      })
      .catch((error) => {
        if (cancelled || error?.name === 'AbortError') return;
        setState((previous) => ({
          status: 'error',
          data: previous.data,
          error: error?.message || 'Match analytics are unavailable right now.',
        }));
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [source, matchId, refreshKey]);

  const { status, data, error } = state;

  return (
    <section
      aria-labelledby={`match-analytics-heading-${matchId}`}
      className="card mt-4 p-5 sm:p-6"
      data-testid={`match-analytics-${matchId}`}
    >
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-india-blue/[0.08] text-india-blue ring-1 ring-inset ring-india-blue/15">
          <BarChart3 className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h3
            id={`match-analytics-heading-${matchId}`}
            className="font-display text-xl font-extrabold uppercase leading-none tracking-wide text-india-navy"
          >
            Match analytics
          </h3>
          <p className="mt-1.5 text-xs text-slate-500">
            Calculated from stored match data - not official broadcasting data.
          </p>
        </div>
      </div>

      {status === 'loading' ? (
        <p className="mt-3 text-sm text-slate-500" role="status">
          Loading match analytics...
        </p>
      ) : null}

      {status === 'error' && !data ? (
        <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-500">
          {error || 'Match analytics are unavailable right now.'}
        </p>
      ) : null}

      {data ? (
        <div className="mt-4 space-y-5">
          {data.available === false && data.reason ? (
            <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-500">
              {data.reason}
            </p>
          ) : null}

          <div>
            <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
              <Gauge className="h-3.5 w-3.5 text-india-blue" aria-hidden="true" />
              Win probability
            </h4>
            <WinProbability winProbability={data.win_probability} />
          </div>

          <div>
            <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
              <TrendingUp className="h-3.5 w-3.5 text-india-blue" aria-hidden="true" />
              Run-rate progression
            </h4>
            {data.run_rate?.available ? (
              <RunRateChart byInnings={data.run_rate.by_innings} />
            ) : (
              <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-500">
                {data.run_rate?.reason || 'Run-rate progression is not available for this match.'}
              </p>
            )}
          </div>

          <div>
            <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
              <Activity className="h-3.5 w-3.5 text-india-blue" aria-hidden="true" />
              Momentum
            </h4>
            {data.momentum?.available ? (
              <div className="mt-2 space-y-2">
                {(data.momentum.latest ?? []).map((entry, index) => (
                  <div
                    key={`${entry.team ?? 'team'}-${entry.innings ?? index}`}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
                  >
                    <span className="font-semibold text-slate-800">
                      {entry.team ?? `Innings ${entry.innings}`}
                    </span>
                    <span className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                      <span
                        className={`rounded-full px-2 py-0.5 font-semibold ${
                          entry.trend === 'accelerating'
                            ? 'bg-emerald-50 text-emerald-700'
                            : entry.trend === 'slowing'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-slate-200 text-slate-700'
                        }`}
                      >
                        {entry.trend}
                      </span>
                      <span>
                        last 3 overs RR {formatNumber(entry.recent_run_rate)} vs innings RR{' '}
                        {formatNumber(entry.overall_run_rate)}
                      </span>
                    </span>
                  </div>
                ))}
                {data.momentum.description ? (
                  <p className="text-xs text-slate-400">{data.momentum.description}</p>
                ) : null}
              </div>
            ) : (
              <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-500">
                {data.momentum?.reason || 'Momentum is not available for this match.'}
              </p>
            )}
          </div>

          <div>
            <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
              Over by over
            </h4>
            {data.over_by_over?.available && Array.isArray(data.over_by_over.overs) ? (
              <>
                {data.over_by_over.partial ? (
                  <p className="mt-2 text-xs font-medium text-amber-700">
                    Partial data: timeline uses only the stored provider commentary available.
                  </p>
                ) : null}
                <div className="mt-2 overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table aria-label="Over by over scoring" className="w-full min-w-[20rem] text-left text-sm">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-semibold">Over</th>
                        <th scope="col" className="px-3 py-2 font-semibold">Innings</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Runs</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Cumulative</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.over_by_over.overs.slice(-12).reverse().flatMap((over) =>
                        (over.innings ?? []).map((entry, index) => (
                          <tr key={`${over.over}-${entry.innings ?? index}`}>
                            <td className="px-3 py-2 font-mono">{over.over}</td>
                            <td className="px-3 py-2 text-slate-700">
                              {entry.team ?? `Innings ${entry.innings}`}
                            </td>
                            <td className="px-3 py-2 text-right font-semibold">
                              {entry.runs}
                              {entry.wickets ? ` / ${entry.wickets}w` : ''}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">
                              {entry.cumulative_runs}/{entry.cumulative_wickets}
                            </td>
                          </tr>
                        )),
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <p className="mt-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-500">
                {data.over_by_over?.reason || 'Over-by-over data is not available for this match.'}
              </p>
            )}
          </div>

          {Array.isArray(data.notes) && data.notes.length > 0 ? (
            <p className="border-t border-slate-100 pt-3 text-xs text-slate-400">
              {data.notes[0]}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
