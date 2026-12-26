import { Suspense, lazy, useMemo } from 'react';
import SceneBoundary from '../intro3d/SceneBoundary.jsx';
import { useSceneSupport } from '../intro3d/useSceneSupport.js';
import { formatDeliveryPosition } from '../../utils/format.js';
import { ballChipClass } from '../../utils/ballDisplay.js';
import {
  currentOverBalls,
  encodeBallKey,
  overBallChip,
  overBallPosition,
  summarizeOver,
} from './match3dData.js';
import MatchStillScene from './MatchStillScene.jsx';

const MatchScene = lazy(() => import('./MatchScene.jsx'));

function chipBall(ball) {
  return {
    is_wicket: ball.wicket,
    extra_type: ball.extraType,
    extra_runs: ball.extras,
    batter_runs: ball.batterRuns,
    runs: ball.runs,
  };
}

export default function Match3DView({ match, events = [] }) {
  const { interactive } = useSceneSupport();
  const balls = useMemo(() => currentOverBalls(match, events), [match, events]);
  const summary = useMemo(() => summarizeOver(balls), [balls]);
  const scorecard = match.scorecard ?? {};
  const scoreLabel = `${scorecard.runs ?? 0}/${scorecard.wickets ?? 0}`;
  const overs = scorecard.overs ?? '0.0';

  const players = [
    { role: 'Striker', name: match.striker, dot: 'bg-signal-blue' },
    { role: 'Non-striker', name: match.non_striker, dot: 'bg-signal-blue' },
    { role: 'Bowler', name: match.current_bowler, dot: 'bg-signal-amber' },
  ].filter((player) => Boolean(player.name));

  const overText =
    balls.length > 0
      ? `${summary.deliveries} ${summary.deliveries === 1 ? 'delivery' : 'deliveries'} · ${summary.runs} ${summary.runs === 1 ? 'run' : 'runs'}${
          summary.wickets > 0
            ? ` · ${summary.wickets} ${summary.wickets === 1 ? 'wicket' : 'wickets'}`
            : ''
        }`
      : 'No deliveries in this over yet';

  const description = `${match.batting_team ?? 'Batting side'} ${scoreLabel} after ${overs} overs. This over: ${overText}.${
    players.length > 0
      ? ` ${players.map((player) => `${player.role}: ${player.name}`).join(', ')}.`
      : ''
  }`;

  return (
    <section
      className="match-feature-bg relative mt-4 overflow-hidden rounded-3xl border border-white/10 text-white shadow-[0_36px_90px_-48px_rgba(3,12,28,0.9)]"
      aria-labelledby="match-3d-heading"
      data-testid="match-3d-view"
      data-mode={interactive ? 'animated' : 'still'}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-300/60 to-transparent"
      />

      <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4 sm:px-7 sm:py-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-1 w-6 rounded-full bg-sky-400" aria-hidden="true" />
            <p className="text-[11px] font-bold uppercase tracking-broadcast text-sky-300">
              3D match experience
            </p>
          </div>
          <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-1">
            <h3
              id="match-3d-heading"
              className="font-display text-2xl font-bold uppercase tracking-wide text-white sm:text-3xl"
            >
              Pitch view
            </h3>
            <p className="pb-0.5 text-xs text-slate-400">
              Current over mapped around the pitch
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wide text-emerald-200">
          <span className="h-2 w-2 rounded-full bg-pitch-400 animate-pulse-dot" aria-hidden="true" />
          {interactive ? 'Live 3D' : 'Static view'}
        </span>
      </div>

      <div className="relative grid lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div
          className="relative aspect-[4/3] w-full overflow-hidden bg-[#040c17] sm:aspect-[16/9] lg:aspect-auto lg:min-h-[520px]"
          role="img"
          aria-label={description}
        >
          {interactive ? (
            <SceneBoundary fallback={<MatchStillScene balls={balls} />}>
              <Suspense fallback={<MatchStillScene balls={balls} />}>
                <MatchScene balls={balls} />
              </Suspense>
            </SceneBoundary>
          ) : (
            <MatchStillScene balls={balls} />
          )}

          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#040c17] via-[#040c17]/10 to-transparent"
          />

          <div className="pointer-events-none absolute left-4 top-4 inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#040c17]/55 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-slate-200 backdrop-blur-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse-dot" aria-hidden="true" />
            Over map
          </div>

          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 p-4 sm:p-5">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-broadcast text-pitch-300">
                {match.batting_team}
              </p>
              <p aria-hidden="true" className="mt-1 flex items-baseline gap-2">
                <span className="font-display text-4xl font-extrabold leading-none tracking-tight text-white sm:text-5xl">
                  {scoreLabel}
                </span>
                <span className="font-mono text-sm text-slate-300">{overs} ov</span>
              </p>
            </div>
            <div
              aria-hidden="true"
              className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-full border border-white/10 bg-[#040c17]/45 px-3 py-1.5 text-[11px] text-slate-200 backdrop-blur-sm"
            >
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-signal-blue" />
                Batting
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-signal-amber" />
                Bowling
              </span>
            </div>
          </div>
        </div>

        <aside className="relative border-t border-white/10 bg-white/[0.025] p-5 sm:p-6 lg:border-l lg:border-t-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="text-xs font-bold uppercase tracking-[0.16em] text-emerald-300">
              This over
            </h4>
            <span className="rounded-full border border-emerald-300/20 bg-emerald-400/10 px-3 py-1 font-mono text-xs font-semibold text-emerald-200">
              {balls.length > 0 ? `${summary.runs} runs` : '—'}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-300" data-testid="match-3d-over-summary">
            {overText}
          </p>

          {balls.length > 0 ? (
            <ol
              className="mt-4 grid grid-cols-4 gap-2"
              aria-label="Current over deliveries"
            >
              {balls.map((ball, index) => (
                <li
                  key={encodeBallKey(ball, index)}
                  title={`${formatDeliveryPosition(ball.innings, ball.over, ball.ball)} — ${overBallChip(ball)}`}
                  className={`flex h-12 min-w-0 flex-col items-center justify-center rounded-xl border px-1.5 font-mono text-xs font-bold shadow-sm ${ballChipClass(chipBall(ball))}`}
                >
                  <span className="text-sm leading-none">{overBallChip(ball)}</span>
                  <span className="mt-1 text-[9px] font-medium leading-none opacity-70">
                    {overBallPosition(ball)}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-4 rounded-xl border border-dashed border-white/15 bg-white/[0.035] px-3 py-3 text-sm text-slate-300">
              Waiting for the first delivery of this over.
            </p>
          )}

          {players.length > 0 ? (
            <div className="mt-5">
              <h5 className="text-[11px] font-bold uppercase tracking-broadcast text-slate-400">
                On the pitch
              </h5>
              <ul className="mt-2 space-y-2 text-sm">
                {players.map((player) => (
                  <li
                    key={player.role}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2.5"
                  >
                    <span className="inline-flex items-center gap-2 text-slate-300">
                      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${player.dot}`} />
                      {player.role}
                    </span>
                    <span className="text-right font-semibold text-white">{player.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="mt-5 rounded-xl border border-white/10 bg-black/20 px-3.5 py-3 text-[11px] leading-relaxed text-slate-400">
            Each glowing pillar shows one delivery of the current over, rising with the runs scored.
            It is a 3D read of the live scorecard — not a ball-tracking or field-placement
            simulation.
          </p>
        </aside>
      </div>
    </section>
  );
}
