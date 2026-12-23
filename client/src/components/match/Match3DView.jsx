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
      className="card-elevated mt-4 overflow-hidden"
      aria-labelledby="match-3d-heading"
      data-testid="match-3d-view"
      data-mode={interactive ? 'animated' : 'still'}
    >
      <div className="panel-header flex-wrap">
        <div>
          <p className="eyebrow">3D match experience</p>
          <h3
            id="match-3d-heading"
            className="mt-1 font-display text-2xl font-bold uppercase tracking-wide text-white"
          >
            Pitch view
          </h3>
        </div>
        <span className="badge-sim">
          <span className="live-dot" aria-hidden="true" />
          {interactive ? 'Live 3D' : 'Static view'}
        </span>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div
          className="relative aspect-[16/10] w-full overflow-hidden bg-night-975 sm:aspect-[16/9] lg:aspect-auto lg:min-h-[340px]"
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
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-night-975 via-transparent to-night-950/10"
          />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-2 p-4">
            <div>
              <p className="eyebrow">{match.batting_team}</p>
              <p aria-hidden="true" className="mt-1 flex items-baseline gap-2">
                <span className="score-display-sm">{scoreLabel}</span>
                <span className="metric text-slate-300">{overs} ov</span>
              </p>
            </div>
            <div
              aria-hidden="true"
              className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400"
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

        <div className="border-t border-white/10 p-5 sm:p-6 lg:border-l lg:border-t-0">
          <div className="flex items-center justify-between gap-3">
            <h4 className="text-sm font-semibold uppercase tracking-[0.14em] text-pitch-300">
              This over
            </h4>
            <span className="font-mono text-xs text-slate-400">
              {balls.length > 0 ? `${summary.runs} runs` : '—'}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-400" data-testid="match-3d-over-summary">
            {overText}
          </p>

          {balls.length > 0 ? (
            <ol className="mt-4 flex flex-wrap gap-1.5" aria-label="Current over deliveries">
              {balls.map((ball, index) => (
                <li
                  key={encodeBallKey(ball, index)}
                  title={`${formatDeliveryPosition(ball.innings, ball.over, ball.ball)} — ${overBallChip(ball)}`}
                  className={`flex h-10 min-w-10 flex-col items-center justify-center rounded-lg border px-2 font-mono text-xs font-bold ${ballChipClass(chipBall(ball))}`}
                >
                  <span>{overBallChip(ball)}</span>
                  <span className="text-[9px] font-medium opacity-70">
                    {overBallPosition(ball)}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-3 text-sm text-slate-400">
              Waiting for the first delivery of this over.
            </p>
          )}

          {players.length > 0 ? (
            <div className="mt-5">
              <h5 className="text-[11px] uppercase tracking-broadcast text-slate-500">
                On the pitch
              </h5>
              <ul className="mt-2 space-y-1.5 text-sm">
                {players.map((player) => (
                  <li
                    key={player.role}
                    className="flex items-center justify-between gap-3 rounded-lg border border-white/5 bg-white/[0.02] px-3 py-2"
                  >
                    <span className="inline-flex items-center gap-2 text-slate-400">
                      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${player.dot}`} />
                      {player.role}
                    </span>
                    <span className="font-medium text-slate-100">{player.name}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <p className="mt-4 text-[11px] leading-relaxed text-slate-500">
            Each glowing pillar shows one delivery of the current over, rising with the runs scored.
            It is a 3D read of the live scorecard — not a ball-tracking or field-placement
            simulation.
          </p>
        </div>
      </div>
    </section>
  );
}
