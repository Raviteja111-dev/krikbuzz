import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, CircleDot, Radio, Target } from 'lucide-react';
import ScorecardExtras from '../match/ScorecardExtras.jsx';
import MatchShareButton from '../match/MatchShareButton.jsx';
import FollowMatchButton from '../match/FollowMatchButton.jsx';
import {
  formatChaseEquation,
  formatDeliveryPosition,
  formatMatchResult,
  formatMatchStatus,
} from '../../utils/format.js';
import { ballChipClass, ballChipLabel } from '../../utils/ballDisplay.js';
import TeamBadge from '../match/TeamBadge.jsx';

const SECTION_TABS = [
  { id: 'match-info', label: 'Match info', href: '#match-detail' },
  { id: 'live', label: 'Live', href: '#live-commentary' },
  { id: 'scorecard', label: 'Scorecard', href: '#scorecard' },
  { id: 'pitch', label: '3D View', href: '#pitch-view' },
  { id: 'discussion', label: 'Discussion', href: '#fan-chat' },
  { id: 'predictions', label: 'Predictions', href: '#predictions' },
];

function formatNumber(value, digits = 2) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : (0).toFixed(digits);
}

function statusPillClass(status) {
  if (status === 'live') {
    return 'inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-rose-100 ring-1 ring-inset ring-rose-400/30';
  }
  if (status === 'upcoming') {
    return 'inline-flex items-center gap-1.5 rounded-full bg-sky-400/15 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-sky-100 ring-1 ring-inset ring-sky-300/25';
  }
  return 'inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-200 ring-1 ring-inset ring-white/15';
}

function PlayerTable({ title, rows, emptyLabel, columns, renderRow }) {
  return (
    <div className="min-w-0">
      <h4 className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-slate-500">
        <span className="h-1.5 w-1.5 rounded-full bg-india-blue" aria-hidden="true" />
        {title}
      </h4>
      <div className="mt-2 overflow-x-auto rounded-xl border border-india-line bg-white">
        <table aria-label={title} className="w-full min-w-[22rem] text-left text-sm">
          <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
            <tr>
              {columns.map((column) => (
                <th
                  key={column.label}
                  scope="col"
                  className={`px-3 py-2.5 font-semibold ${column.align ?? ''}`}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-3 py-3 text-sm text-slate-400">
                  {emptyLabel}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.name} className="text-slate-700">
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

export default function MatchScoreboard({ match, fullBleed = false }) {
  const scorecard = match.scorecard ?? {};
  const batters = match.batters ?? scorecard.batters ?? [];
  const bowlers = match.bowlers ?? scorecard.bowlers ?? [];
  const recentBalls = match.recent_balls ?? [];
  const isLive = match.status === 'live';
  const isUpcoming = match.status === 'upcoming';
  const chase = match.chase ?? null;
  const result = formatMatchResult(match);
  const [activeTab, setActiveTab] = useState('live');

  return (
    <article
      aria-labelledby={`match-${match.id}-title`}
      className={fullBleed ? 'relative' : 'card-elevated overflow-hidden'}
      data-testid={`match-${match.id}`}
    >
      <div className={fullBleed ? 'relative text-white' : 'relative overflow-hidden bg-india-navy text-white'}>
        <div className={fullBleed ? 'relative pb-6 pt-2 sm:pt-3' : 'p-5 sm:p-7'}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-slate-400">
                <span className={statusPillClass(match.status)}>
                  {isLive ? (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-rose-300 animate-pulse-dot"
                      aria-hidden="true"
                    />
                  ) : null}
                  {formatMatchStatus(match.status)}
                </span>
                <span>
                  Game {match.current_game_no ?? match.game_no ?? 1} · Innings{' '}
                  {match.current_innings ?? 1}
                </span>
              </p>
              <h3
                id={`match-${match.id}-title`}
                className="mt-3 font-display text-3xl font-bold uppercase leading-none tracking-wide text-white sm:text-4xl lg:text-[2.7rem]"
              >
                {match.name}
              </h3>
              <p className="mt-2 text-sm text-slate-300">
                {match.batting_team} batting · {match.bowling_team} bowling
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300/25 bg-amber-300/10 px-2.5 py-1 text-[11px] font-semibold text-amber-100">
                <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden="true" />
                Simulated demo data
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[11px] text-slate-200">
                <Radio className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                <code>{match.id}</code>
              </span>
            </div>
          </div>

          <div className="mt-6 grid gap-5 border-t border-white/10 pt-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.9fr)_auto] lg:items-center">
            <div className="flex min-w-0 items-center gap-4 sm:gap-5">
              <TeamBadge
                name={match.batting_team}
                size="lg"
                className="h-16 w-16 shrink-0 rounded-2xl text-xl shadow-lg shadow-black/30 ring-1 ring-white/15"
              />
              <div className="min-w-0">
                <p className="font-display text-2xl font-bold uppercase leading-none tracking-wide text-white sm:text-3xl lg:text-4xl">
                  {match.batting_team}
                </p>
                <div className="mt-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <p
                    aria-label={`${match.batting_team} ${scorecard.runs ?? 0}/${scorecard.wickets ?? 0}`}
                    className="font-display text-4xl font-extrabold leading-none text-sky-200 sm:text-5xl lg:text-6xl"
                  >
                    {scorecard.runs ?? 0}
                    <span className="text-2xl font-bold text-white/60 sm:text-3xl">
                      /{scorecard.wickets ?? 0}
                    </span>
                  </p>
                  <span className="font-mono text-sm text-slate-300">
                    {scorecard.overs ?? '0.0'} ov
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/[0.045] px-4 py-4 text-left lg:text-center">
              {isUpcoming ? (
                <>
                  <p className="font-display text-2xl font-bold uppercase leading-tight tracking-wide text-india-saffron sm:text-3xl">
                    Yet to begin
                  </p>
                  <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
                    Fixture
                  </p>
                </>
              ) : result ? (
                <>
                  <p className="font-display text-2xl font-bold uppercase leading-tight tracking-wide text-india-saffron sm:text-3xl">
                    {result}
                  </p>
                  <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
                    Result
                  </p>
                </>
              ) : chase ? (
                <>
                  <p className="font-display text-2xl font-bold uppercase leading-tight tracking-wide text-india-saffron sm:text-3xl">
                    {formatChaseEquation(chase)}
                  </p>
                  <p className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-300">
                    <Target className="h-3.5 w-3.5 text-india-saffron" aria-hidden="true" />
                    {isLive ? 'Chase' : 'Result'}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-slate-400">
                    Target {chase.target} · RRR {formatNumber(chase.required_run_rate)}
                  </p>
                </>
              ) : (
                <>
                  <p className="font-display text-2xl font-bold uppercase leading-tight tracking-wide text-india-saffron sm:text-3xl">
                    {isLive ? 'Match in progress' : formatMatchStatus(match.status)}
                  </p>
                  <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.18em] text-slate-400">
                    Live score
                  </p>
                </>
              )}
            </div>

            <dl className="grid grid-cols-3 gap-2.5 sm:gap-3 lg:min-w-[260px]">
              <div className="rounded-xl border border-white/10 bg-white/[0.055] px-3 py-2.5 text-left">
                <dt className="text-[10px] font-bold uppercase tracking-broadcast text-slate-400">
                  Overs
                </dt>
                <dd className="metric mt-1 text-base text-white">
                  {scorecard.overs ?? '0.0'}
                </dd>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.055] px-3 py-2.5 text-left">
                <dt className="text-[10px] font-bold uppercase tracking-broadcast text-slate-400">
                  CRR
                </dt>
                <dd className="metric mt-1 text-base text-white">
                  {formatNumber(scorecard.run_rate)}
                </dd>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/[0.055] px-3 py-2.5 text-left">
                <dt className="text-[10px] font-bold uppercase tracking-broadcast text-slate-400">
                  Balls
                </dt>
                <dd className="metric mt-1 text-base text-white">
                  {scorecard.legal_balls ?? 0}
                </dd>
              </div>
            </dl>
          </div>

          {match.striker || match.non_striker || match.current_bowler ? (
            <div className="mt-5 flex flex-wrap gap-2 text-xs">
              {match.striker ? (
                <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/25 bg-emerald-400/10 px-3 py-1.5 text-emerald-50">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-300" aria-hidden="true" />
                  <span className="text-emerald-100/70">Striker</span>{' '}
                  <span className="font-semibold text-white">{match.striker}</span>
                </span>
              ) : null}
              {match.non_striker ? (
                <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.07] px-3 py-1.5 text-slate-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-sky-300" aria-hidden="true" />
                  <span className="text-slate-400">Non-striker</span>{' '}
                  <span className="font-semibold text-white">{match.non_striker}</span>
                </span>
              ) : null}
              {match.current_bowler ? (
                <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.07] px-3 py-1.5 text-slate-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden="true" />
                  <span className="text-slate-400">Bowling</span>{' '}
                  <span className="font-semibold text-white">{match.current_bowler}</span>
                </span>
              ) : null}
            </div>
          ) : null}

          {fullBleed ? (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <FollowMatchButton source="simulated" matchId={match.id} />
              <MatchShareButton source="simulated" matchId={match.id} />
              <Link
                to="/intelligence"
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/10"
              >
                Ask Cricket AI
              </Link>
            </div>
          ) : null}

          <nav
            aria-label="Match sections"
            className="no-scrollbar mt-6 flex gap-1.5 overflow-x-auto border-t border-white/10 pt-4"
          >
            {SECTION_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <a
                  key={tab.id}
                  href={tab.href}
                  onClick={() => setActiveTab(tab.id)}
                  aria-current={active ? 'true' : undefined}
                  className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-semibold transition ${
                    active
                      ? 'bg-white text-india-navy shadow-sm'
                      : 'text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {tab.label}
                </a>
              );
            })}
          </nav>
        </div>
      </div>

      <div className={fullBleed ? 'pb-7' : ''}>
        <div
          id="scorecard"
          className={`scroll-mt-24 bg-white p-5 text-slate-900 sm:p-7 ${
            fullBleed
              ? 'rounded-3xl border border-india-line shadow-[0_28px_70px_-42px_rgba(2,10,24,0.85)]'
              : 'rounded-b-2xl border-x border-b border-india-line'
          }`}
        >
          <section aria-label="Recent deliveries">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-india-blue/[0.08] text-india-blue ring-1 ring-inset ring-india-blue/15">
                <Activity className="h-4 w-4" aria-hidden="true" />
              </span>
              <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-india-blue">
                Recent balls
              </h4>
            </div>
            {recentBalls.length === 0 ? (
              <p className="mt-2 text-sm text-slate-400">No deliveries yet.</p>
            ) : (
              <ol className="mt-3 flex flex-wrap gap-2" aria-label="Recent ball outcomes">
                {recentBalls.map((ball) => (
                  <li
                    key={ball.seq}
                    className={`flex h-9 min-w-9 items-center justify-center rounded-lg border px-2 font-mono text-xs font-bold ${ballChipClass(ball)}`}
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

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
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
                  <td className="px-3 py-2.5 font-semibold text-slate-900">
                    <Link
                      to={`/players/${encodeURIComponent(batter.name)}`}
                      className="hover:text-india-blue hover:underline"
                    >
                      {batter.name}
                    </Link>
                    {batter.is_out ? (
                      <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                        out
                      </span>
                    ) : null}
                    {batter.dismissal ? (
                      <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
                        {batter.dismissal}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 text-right font-bold text-slate-900">{batter.runs}</td>
                  <td className="px-3 py-2.5 text-right">{batter.balls}</td>
                  <td className="px-3 py-2.5 text-right">{batter.fours}</td>
                  <td className="px-3 py-2.5 text-right">{batter.sixes}</td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {formatNumber(batter.strike_rate)}
                  </td>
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
                  <td className="px-3 py-2.5 font-semibold text-slate-900">
                    <Link
                      to={`/players/${encodeURIComponent(bowler.name)}`}
                      className="hover:text-india-blue hover:underline"
                    >
                      {bowler.name}
                    </Link>
                    {bowler.maidens > 0 || bowler.wides > 0 || bowler.no_balls > 0 ? (
                      <span className="mt-0.5 block text-[11px] font-normal text-slate-500">
                        {bowler.maidens > 0 ? `${bowler.maidens} maiden${bowler.maidens === 1 ? '' : 's'}` : ''}
                        {bowler.maidens > 0 && (bowler.wides > 0 || bowler.no_balls > 0) ? ' - ' : ''}
                        {bowler.wides > 0 ? `${bowler.wides} wd` : ''}
                        {bowler.wides > 0 && bowler.no_balls > 0 ? ' ' : ''}
                        {bowler.no_balls > 0 ? `${bowler.no_balls} nb` : ''}
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">{bowler.overs}</td>
                  <td className="px-3 py-2.5 text-right">{bowler.runs}</td>
                  <td className="px-3 py-2.5 text-right font-bold text-slate-900">
                    {bowler.wickets}
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono">
                    {formatNumber(bowler.economy)}
                  </td>
                </>
              )}
            />
          </div>

          <ScorecardExtras scorecard={scorecard} />
        </div>
      </div>
    </article>
  );
}

export function MatchScoreboardPlaceholder() {
  return (
    <div className="card mt-6 p-6 sm:p-8" role="status" aria-busy="true">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-india-blue/[0.08] text-india-blue ring-1 ring-inset ring-india-blue/15">
          <CircleDot className="h-5 w-5 animate-pulse" aria-hidden="true" />
        </span>
        <p className="text-sm font-medium text-slate-600">Loading live match…</p>
      </div>
    </div>
  );
}
