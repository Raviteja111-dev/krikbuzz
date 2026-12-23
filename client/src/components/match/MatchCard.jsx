import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, Radio, Trophy } from 'lucide-react';
import {
  formatChaseEquation,
  formatMatchResult,
  formatMatchStatus,
} from '../../utils/format.js';
import { ballChipClass, ballChipLabel } from '../../utils/ballDisplay.js';

function statusBadgeClass(status) {
  if (status === 'live') return 'badge-live border-pitch-400/30 bg-pitch-500/10 text-pitch-200';
  if (status === 'upcoming') return 'badge border-signal-cyan/25 bg-signal-cyan/10 text-signal-cyan';
  return 'badge';
}

export default function MatchCard({ match }) {
  const scorecard = match.scorecard ?? {};
  const recentBalls = (match.recent_balls ?? []).slice(-6);
  const isLive = match.status === 'live';
  const isUpcoming = match.status === 'upcoming';
  const result = formatMatchResult(match);

  return (
    <article
      className="card-elevated group flex min-w-0 flex-col overflow-hidden transition duration-200 ease-out-expo hover:border-pitch-400/30 hover:shadow-glow"
      data-testid={`match-card-${match.id}`}
    >
      <div className="relative flex-1 p-5 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-pitch-400/50 to-transparent"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={statusBadgeClass(match.status)}>
            {isLive ? (
              <span className="live-dot h-1.5 w-1.5" aria-hidden="true" />
            ) : isUpcoming ? (
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {formatMatchStatus(match.status)}
          </span>
          <span className="badge border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] text-slate-400">
            <Radio className="h-3 w-3 text-pitch-400" aria-hidden="true" />
            <code>{match.id}</code>
          </span>
        </div>

        <h3 className="mt-3 font-display text-2xl font-bold uppercase leading-none tracking-wide text-white">
          <Link
            to={`/match/${encodeURIComponent(match.id)}`}
            className="transition hover:text-pitch-200"
          >
            {match.name}
          </Link>
        </h3>

        {isUpcoming ? (
          <div className="mt-5 rounded-xl border border-white/10 bg-white/[0.03] p-4">
            <p className="text-xs uppercase tracking-broadcast text-slate-500">Fixture</p>
            <p className="mt-2 font-display text-xl font-semibold uppercase tracking-wide text-slate-100">
              {match.team1} <span className="text-slate-500">vs</span> {match.team2}
            </p>
            <p className="mt-2 text-sm text-slate-400">
              Yet to begin · Game {match.current_game_no ?? match.game_no ?? 1} · Innings{' '}
              {match.current_innings ?? 1}
            </p>
          </div>
        ) : (
          <>
            <div className="mt-5 flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="eyebrow">{match.batting_team}</p>
                <p
                  aria-label={`${match.batting_team} ${scorecard.runs ?? 0}/${scorecard.wickets ?? 0}`}
                  className="score-display-sm mt-1.5"
                >
                  {scorecard.runs ?? 0}
                  <span className="text-[0.58em] font-semibold text-slate-400">
                    /{scorecard.wickets ?? 0}
                  </span>
                </p>
              </div>
              <dl className="flex items-end gap-4 text-right">
                <div>
                  <dt className="text-[10px] uppercase tracking-broadcast text-slate-500">Overs</dt>
                  <dd className="metric mt-1 text-sm text-white">{scorecard.overs ?? '0.0'}</dd>
                </div>
                <div>
                  <dt className="text-[10px] uppercase tracking-broadcast text-slate-500">CRR</dt>
                  <dd className="metric mt-1 text-sm text-white">
                    {(Number(scorecard.run_rate) || 0).toFixed(2)}
                  </dd>
                </div>
              </dl>
            </div>

            <p className="mt-2 text-sm text-slate-400">
              {match.bowling_team} bowling · Game {match.current_game_no ?? match.game_no ?? 1} ·
              Innings {match.current_innings ?? 1}
            </p>

            {isLive && match.chase ? (
              <p className="mt-3 rounded-xl border border-signal-cyan/20 bg-signal-cyan/[0.06] px-3 py-2 text-sm font-medium text-slate-100">
                {formatChaseEquation(match.chase)}
                <span className="ml-2 font-mono text-xs text-slate-400">
                  RRR {(Number(match.chase.required_run_rate) || 0).toFixed(2)}
                </span>
              </p>
            ) : null}

            {result ? (
              <p className="mt-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm font-medium text-slate-100">
                {result}
              </p>
            ) : null}

            {recentBalls.length > 0 ? (
              <ol className="mt-4 flex flex-wrap gap-1.5" aria-label={`${match.name} recent balls`}>
                {recentBalls.map((ball) => (
                  <li
                    key={ball.seq}
                    className={`flex h-8 min-w-8 items-center justify-center rounded-full border px-1.5 font-mono text-[11px] font-bold ${ballChipClass(ball)}`}
                  >
                    {ballChipLabel(ball)}
                  </li>
                ))}
              </ol>
            ) : null}

            {isLive && (match.striker || match.current_bowler) ? (
              <p className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-400">
                {match.striker ? (
                  <span>
                    <span className="text-slate-500">On strike</span>{' '}
                    <span className="font-medium text-slate-200">{match.striker}</span>
                  </span>
                ) : null}
                {match.current_bowler ? (
                  <span>
                    <span className="text-slate-500">Bowling</span>{' '}
                    <span className="font-medium text-slate-200">{match.current_bowler}</span>
                  </span>
                ) : null}
              </p>
            ) : null}
          </>
        )}
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-white/[0.015] px-5 py-4 sm:px-6">
        <span className="badge-sim border-amber-400/20 bg-amber-400/10 px-2.5 py-0.5 text-[11px] text-amber-200/90">
          Simulated demo data
        </span>
        <Link
          to={`/match/${encodeURIComponent(match.id)}`}
          className="btn-secondary px-3 py-2 text-xs"
        >
          Open match centre
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
