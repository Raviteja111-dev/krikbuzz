import { Activity, CircleDot, Radio } from 'lucide-react';
import { formatDeliveryPosition } from '../../utils/format.js';

function formatNumber(value, digits = 2) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : (0).toFixed(digits);
}

function ballChipLabel(ball) {
  if (ball.is_wicket) return 'W';
  if (ball.extra_type === 'wide') return ball.extra_runs > 1 ? `${ball.extra_runs}wd` : 'wd';
  if (ball.extra_type === 'no_ball') return ball.extra_runs > 1 ? `${ball.extra_runs}nb` : 'nb';
  if (ball.extra_type === 'bye') return `${ball.extra_runs}b`;
  if (ball.extra_type === 'leg_bye') return `${ball.extra_runs}lb`;
  return String(ball.batter_runs ?? ball.runs ?? 0);
}

function ballChipClass(ball) {
  if (ball.is_wicket) {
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

function PlayerTable({ title, rows, emptyLabel, columns, renderRow }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">{title}</h4>
      <div className="mt-2 overflow-x-auto rounded-xl border border-white/10">
        <table aria-label={title} className="w-full min-w-[22rem] text-left text-sm">
          <thead className="bg-white/[0.03] text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {columns.map((column) => (
                <th key={column.label} scope="col" className={`px-3 py-2 font-medium ${column.align ?? ''}`}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/5">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-3 text-sm text-slate-500">
                  {emptyLabel}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.name} className="text-slate-200">
                  {renderRow(row)}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function MatchScoreboard({ match }) {
  const scorecard = match.scorecard ?? {};
  const batters = match.batters ?? scorecard.batters ?? [];
  const bowlers = match.bowlers ?? scorecard.bowlers ?? [];
  const recentBalls = match.recent_balls ?? [];
  const isLive = match.status === 'live';

  return (
    <article
      aria-labelledby={`match-${match.id}-title`}
      className="card mt-6 overflow-hidden"
      data-testid={`match-${match.id}`}
    >
      <div className="border-b border-white/10 bg-white/[0.02] p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] ${
                  isLive
                    ? 'bg-pitch-500/15 text-pitch-300'
                    : 'bg-white/10 text-slate-300'
                }`}
              >
                {isLive ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-pitch-400 animate-pulse-dot" aria-hidden="true" />
                ) : null}
                {isLive ? 'Live' : match.status}
              </span>
              Game {match.current_game_no ?? match.game_no ?? 1} · Innings{' '}
              {match.current_innings ?? 1}
            </p>
            <h3 id={`match-${match.id}-title`} className="mt-2 text-lg font-bold tracking-tight text-white sm:text-xl">
              {match.name}
            </h3>
            <p className="mt-1 text-sm text-slate-400">
              {match.batting_team} batting · {match.bowling_team} bowling
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/25 bg-amber-400/10 px-3 py-1 text-xs text-amber-200">
              Simulated demo data
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300">
              <Radio className="h-3.5 w-3.5 text-pitch-400" aria-hidden="true" />
              <code className="text-slate-400">{match.id}</code>
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-end gap-x-6 gap-y-3">
          <div>
            <p className="text-xs uppercase tracking-wide text-slate-500">{match.batting_team}</p>
            <p
              aria-label={`${match.batting_team} ${scorecard.runs ?? 0}/${scorecard.wickets ?? 0}`}
              className="mt-1 text-4xl font-extrabold tracking-tight text-white"
            >
              {scorecard.runs ?? 0}
              <span className="text-2xl font-semibold text-slate-400">/{scorecard.wickets ?? 0}</span>
            </p>
          </div>
          <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Overs</dt>
              <dd className="mt-0.5 font-semibold text-slate-100">{scorecard.overs ?? '0.0'}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Run rate</dt>
              <dd className="mt-0.5 font-semibold text-slate-100">{formatNumber(scorecard.run_rate)}</dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wide text-slate-500">Legal balls</dt>
              <dd className="mt-0.5 font-semibold text-slate-100">{scorecard.legal_balls ?? 0}</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="space-y-6 p-5 sm:p-6">
        <section aria-label="Recent deliveries">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-pitch-400" aria-hidden="true" />
            <h4 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
              Recent balls
            </h4>
          </div>
          {recentBalls.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No deliveries yet.</p>
          ) : (
            <ol className="mt-3 flex flex-wrap gap-2" aria-label="Recent ball outcomes">
              {recentBalls.map((ball) => (
                <li
                  key={ball.seq}
                  className={`flex h-9 min-w-9 items-center justify-center rounded-full border px-2 text-xs font-bold ${ballChipClass(ball)}`}
                  title={`${formatDeliveryPosition(
                    ball.innings ?? match.current_innings ?? 1,
                    ball.over,
                    ball.ball,
                  )} — ${ball.commentary || ballChipLabel(ball)}`}
                >
                  {ballChipLabel(ball)}
                </li>
              ))}
            </ol>
          )}
        </section>

        <div className="grid gap-6 lg:grid-cols-2">
          <PlayerTable
            title="Batting"
            rows={batters}
            emptyLabel="No batter statistics yet."
            columns={[
              { label: 'Batter' },
              { label: 'R', align: 'text-right' },
              { label: 'B', align: 'text-right' },
              { label: '4s', align: 'text-right' },
              { label: '6s', align: 'text-right' },
              { label: 'SR', align: 'text-right' },
            ]}
            renderRow={(batter) => (
              <>
                <td className="px-3 py-2 font-medium text-white">
                  {batter.name}
                  {batter.is_out ? (
                    <span className="ml-2 text-[11px] font-normal text-slate-500">out</span>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-right font-semibold">{batter.runs}</td>
                <td className="px-3 py-2 text-right">{batter.balls}</td>
                <td className="px-3 py-2 text-right">{batter.fours}</td>
                <td className="px-3 py-2 text-right">{batter.sixes}</td>
                <td className="px-3 py-2 text-right">{formatNumber(batter.strike_rate)}</td>
              </>
            )}
          />

          <PlayerTable
            title="Bowling"
            rows={bowlers}
            emptyLabel="No bowler statistics yet."
            columns={[
              { label: 'Bowler' },
              { label: 'O', align: 'text-right' },
              { label: 'R', align: 'text-right' },
              { label: 'W', align: 'text-right' },
              { label: 'Econ', align: 'text-right' },
            ]}
            renderRow={(bowler) => (
              <>
                <td className="px-3 py-2 font-medium text-white">{bowler.name}</td>
                <td className="px-3 py-2 text-right">{bowler.overs}</td>
                <td className="px-3 py-2 text-right">{bowler.runs}</td>
                <td className="px-3 py-2 text-right font-semibold">{bowler.wickets}</td>
                <td className="px-3 py-2 text-right">{formatNumber(bowler.economy)}</td>
              </>
            )}
          />
        </div>
      </div>
    </article>
  );
}

export function MatchScoreboardPlaceholder() {
  return (
    <div className="card mt-6 p-6 sm:p-8" role="status" aria-busy="true">
      <div className="flex items-center gap-3">
        <CircleDot className="h-5 w-5 text-pitch-400" aria-hidden="true" />
        <p className="text-sm text-slate-300">Loading live match…</p>
      </div>
    </div>
  );
}
