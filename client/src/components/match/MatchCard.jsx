import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, Radio, TrendingUp, Trophy } from 'lucide-react';
import {
  formatChaseEquation,
  formatMatchResult,
  formatMatchStatus,
} from '../../utils/format.js';
import { ballChipClass, ballChipLabel } from '../../utils/ballDisplay.js';
import TeamBadge from './TeamBadge.jsx';

function statusBadgeClass(status) {
  if (status === 'live') return 'badge-live';
  if (status === 'upcoming') {
    return 'inline-flex items-center gap-1.5 rounded-full border border-india-blue/20 bg-india-blue/[0.07] px-3 py-1 text-xs font-bold uppercase tracking-wider text-india-blue';
  }
  return 'inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-slate-600';
}

function matchAccent(status) {
  if (status === 'live') return 'from-rose-500 via-rose-400 to-amber-400';
  if (status === 'upcoming') return 'from-india-blue to-india-blue-bright';
  return 'from-slate-400 to-slate-300';
}

function StatCell({ label, value }) {
  return (
    <div className="rounded-lg border border-slate-100 bg-white px-3 py-2">
      <dt className="text-[9px] font-bold uppercase tracking-[0.16em] text-slate-400">{label}</dt>
      <dd className="mt-0.5 font-mono text-xs font-semibold text-slate-800">{value}</dd>
    </div>
  );
}

export default function MatchCard({ match }) {
  const scorecard = match.scorecard ?? {};
  const recentBalls = (match.recent_balls ?? []).slice(-6);
  const isLive = match.status === 'live';
  const isUpcoming = match.status === 'upcoming';
  const result = formatMatchResult(match);
  const matchPath = `/match/${encodeURIComponent(match.id)}`;

  return (
    <article
      className="card-elevated group flex min-w-0 flex-col overflow-hidden hover:-translate-y-0.5 hover:border-india-blue/35 hover:shadow-lift"
      data-testid={`match-card-${match.id}`}
    >
      <div
        aria-hidden="true"
        className={`h-1 w-full bg-gradient-to-r ${matchAccent(match.status)}`}
      />

      <div className="relative flex-1 p-5 sm:p-6">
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
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] text-slate-500">
            <Radio className="h-3 w-3 text-india-blue" aria-hidden="true" />
            <code>{match.id}</code>
          </span>
        </div>

        <h3 className="mt-3 font-display text-2xl font-bold uppercase leading-none tracking-wide text-slate-900">
          <Link to={matchPath} className="transition hover:text-india-blue">
            {match.name}
          </Link>
        </h3>

        {isUpcoming ? (
          <div className="mt-5 rounded-2xl border border-india-blue/15 bg-gradient-to-br from-india-blue/[0.06] to-white p-4">
            <p className="text-[10px] font-bold uppercase tracking-broadcast text-india-blue">
              Fixture
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <div className="flex min-w-0 items-center gap-2.5">
                <TeamBadge name={match.team1} />
                <span className="truncate font-display text-lg font-bold uppercase tracking-wide text-slate-900">
                  {match.team1}
                </span>
              </div>
              <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400 ring-1 ring-inset ring-slate-200">
                vs
              </span>
              <div className="flex min-w-0 items-center gap-2.5">
                <TeamBadge name={match.team2} />
                <span className="truncate font-display text-lg font-bold uppercase tracking-wide text-slate-900">
                  {match.team2}
                </span>
              </div>
            </div>
            <p className="mt-3 text-sm text-slate-500">
              {`Yet to begin · Game ${match.current_game_no ?? match.game_no ?? 1} · Innings ${
                match.current_innings ?? 1
              }`}
            </p>
          </div>
        ) : (
          <>
            <div className="mt-5 space-y-2">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-100 bg-emerald-50/60 px-3 py-2.5">
                <div className="flex min-w-0 items-center gap-2.5">
                  <TeamBadge name={match.batting_team} />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {match.batting_team}
                    </p>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                      Batting
                    </p>
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p
                    aria-label={`${match.batting_team} ${scorecard.runs ?? 0}/${scorecard.wickets ?? 0}`}
                    className="font-display text-3xl font-extrabold leading-none text-slate-900"
                  >
                    {scorecard.runs ?? 0}
                    <span className="text-lg font-bold text-slate-400">
                      /{scorecard.wickets ?? 0}
                    </span>
                  </p>
                  <p className="mt-0.5 font-mono text-[11px] text-slate-500">
                    {scorecard.overs ?? '0.0'} overs
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <TeamBadge name={match.bowling_team} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-600">
                      {match.bowling_team}
                    </p>
                    <p className="text-[10px] uppercase tracking-wider text-slate-400">Bowling</p>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-slate-400">
                  Game {match.current_game_no ?? match.game_no ?? 1} · Inn{' '}
                  {match.current_innings ?? 1}
                </span>
              </div>
            </div>

            <dl className="mt-3 grid grid-cols-3 gap-2">
              <StatCell label="Overs" value={scorecard.overs ?? '0.0'} />
              <StatCell
                label="Run rate"
                value={(Number(scorecard.run_rate) || 0).toFixed(2)}
              />
              <StatCell label="Balls" value={scorecard.legal_balls ?? 0} />
            </dl>

            {isLive && match.chase ? (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-india-blue/20 bg-india-blue/[0.05] px-3.5 py-2.5">
                <p className="text-sm font-semibold text-india-navy">
                  {formatChaseEquation(match.chase)}
                </p>
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-india-blue ring-1 ring-inset ring-india-blue/20">
                  <TrendingUp className="h-3 w-3" aria-hidden="true" />
                  RRR {(Number(match.chase.required_run_rate) || 0).toFixed(2)}
                </span>
              </div>
            ) : null}

            {result ? (
              <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-800">
                {result}
              </p>
            ) : null}

            {recentBalls.length > 0 ? (
              <ol
                className="mt-4 flex flex-wrap gap-1.5"
                aria-label={`${match.name} recent balls`}
              >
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
              <p className="mt-4 flex flex-wrap gap-2 text-xs text-slate-500">
                {match.striker ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1">
                    <span className="text-slate-400">On strike</span>
                    <span className="font-semibold text-slate-800">{match.striker}</span>
                  </span>
                ) : null}
                {match.current_bowler ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1">
                    <span className="text-slate-400">Bowling</span>
                    <span className="font-semibold text-slate-800">{match.current_bowler}</span>
                  </span>
                ) : null}
              </p>
            ) : null}
          </>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:px-6">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" />
          Simulated demo data
        </span>
        <Link
          to={matchPath}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-india-blue px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-india-blue-bright"
        >
          Open match centre
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
