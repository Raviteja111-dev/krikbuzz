import { Activity, CircleDot, Radio, Target, TrendingUp } from 'lucide-react';
import { formatChaseEquation, formatDeliveryPosition, formatMatchStatus, formatMatchResult } from '../../utils/format.js';
import { ballChipClass, ballChipLabel } from '../../utils/ballDisplay.js';

function formatNumber(value, digits = 2) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : (0).toFixed(digits);
}

function PlayerTable({ title, rows, emptyLabel, columns, renderRow }) {
  return (
    <div className="min-w-0">
      <h4 className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">{title}</h4>
      <div className="mt-2 overflow-x-auto rounded-xl border border-white/10 bg-white/[0.015]">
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
  const chase = match.chase ?? null;
  const result = formatMatchResult(match);

  return (
    <article
      aria-labelledby={`match-${match.id}-title`}
      className="card-elevated mt-6 overflow-hidden"
      data-testid={`match-${match.id}`}
    >
      <div className="relative border-b border-white/10 bg-card-spot p-5 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-pitch-400/60 to-transparent"
        />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] ${
                  isLive
                    ? 'bg-pitch-500/15 text-pitch-300'
                    : match.status === 'upcoming'
                      ? 'bg-signal-cyan/10 text-signal-cyan'
                      : 'bg-white/10 text-slate-300'
                }`}
              >
                {isLive ? (
                  <span className="h-1.5 w-1.5 rounded-full bg-pitch-400 animate-pulse-dot" aria-hidden="true" />
                ) : null}
                {formatMatchStatus(match.status)}
              </span>
              Game {match.current_game_no ?? match.game_no ?? 1} · Innings{' '}
              {match.current_innings ?? 1}
            </p>
            <h3
              id={`match-${match.id}-title`}
              className="mt-2 font-display text-2xl font-bold uppercase leading-none tracking-wide text-white sm:text-3xl"
            >
              {match.name}
            </h3>
            <p className="mt-2 text-sm text-slate-400">
              {match.batting_team} batting · {match.bowling_team} bowling
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="badge-sim border-amber-400/25 bg-amber-400/10 text-amber-200">
              Simulated demo data
            </span>
            <span className="badge">
              <Radio className="h-3.5 w-3.5 text-pitch-400" aria-hidden="true" />
              <code className="text-slate-400">{match.id}</code>
            </span>
          </div>
        </div>

        <div className="mt-6 grid gap-5 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:items-end">
          <div>
            <p className="eyebrow">{match.batting_team}</p>
            <p
              aria-label={`${match.batting_team} ${scorecard.runs ?? 0}/${scorecard.wickets ?? 0}`}
              className="score-display mt-2 text-glow"
            >
              {scorecard.runs ?? 0}
              <span className="text-[0.55em] font-semibold text-slate-400">
                /{scorecard.wickets ?? 0}
              </span>
            </p>
            <p className="mt-2 text-sm text-slate-400">
              {scorecard.overs ?? '0.0'} overs
              {match.status === 'upcoming' ? ' · Yet to begin' : ''}
            </p>
          </div>

          <div className="space-y-3">
            <dl className="grid grid-cols-3 gap-2 sm:gap-3">
              <div className="stat-tile px-3 py-2.5">
                <dt className="text-[10px] uppercase tracking-broadcast text-slate-500">Overs</dt>
                <dd className="metric mt-1 text-base text-white">{scorecard.overs ?? '0.0'}</dd>
              </div>
              <div className="stat-tile px-3 py-2.5">
                <dt className="text-[10px] uppercase tracking-broadcast text-slate-500">Run rate</dt>
                <dd className="metric mt-1 text-base text-white">
                  {formatNumber(scorecard.run_rate)}
                </dd>
              </div>
              <div className="stat-tile px-3 py-2.5">
                <dt className="text-[10px] uppercase tracking-broadcast text-slate-500">Balls</dt>
                <dd className="metric mt-1 text-base text-white">{scorecard.legal_balls ?? 0}</dd>
              </div>
            </dl>

            {chase ? (
              <div className="rounded-xl border border-signal-cyan/20 bg-signal-cyan/[0.06] px-3.5 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-signal-cyan">
                    <Target className="h-3.5 w-3.5" aria-hidden="true" />
                    {isLive ? 'Chase' : 'Result'}
                  </p>
                  <span className="metric text-xs text-slate-300">Target {chase.target}</span>
                </div>
                {isLive ? (
                  <p className="mt-1.5 text-sm font-medium text-slate-100">
                    {formatChaseEquation(chase)}
                    <span className="ml-2 inline-flex items-center gap-1 text-xs text-slate-400">
                      <TrendingUp className="h-3 w-3" aria-hidden="true" />
                      RRR {formatNumber(chase.required_run_rate)}
                    </span>
                  </p>
                ) : (
                  <p className="mt-1.5 text-sm font-medium text-slate-100">
                    {result ?? formatChaseEquation(chase)}
                  </p>
                )}
              </div>
            ) : result ? (
              <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-3 text-sm font-medium text-slate-100">
                {result}
              </p>
            ) : null}
          </div>
        </div>

        {match.striker || match.non_striker || match.current_bowler ? (
          <div className="mt-5 flex flex-wrap gap-2 text-xs">
            {match.striker ? (
              <span className="badge border-pitch-400/20 bg-pitch-500/[0.08] text-pitch-100">
                <span className="text-slate-500">Striker</span> {match.striker}
              </span>
            ) : null}
            {match.non_striker ? (
              <span className="badge">
                <span className="text-slate-500">Non-striker</span> {match.non_striker}
              </span>
            ) : null}
            {match.current_bowler ? (
              <span className="badge">
                <span className="text-slate-500">Bowling</span> {match.current_bowler}
              </span>
            ) : null}
          </div>
        ) : null}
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
                  className={`flex h-9 min-w-9 items-center justify-center rounded-full border px-2 font-mono text-xs font-bold ${ballChipClass(ball)}`}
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
                <td className="px-3 py-2 text-right font-mono">{formatNumber(batter.strike_rate)}</td>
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
                <td className="px-3 py-2 text-right font-mono">{bowler.overs}</td>
                <td className="px-3 py-2 text-right">{bowler.runs}</td>
                <td className="px-3 py-2 text-right font-semibold">{bowler.wickets}</td>
                <td className="px-3 py-2 text-right font-mono">{formatNumber(bowler.economy)}</td>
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
