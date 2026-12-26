import { Suspense, lazy } from 'react';
import SceneBoundary from './SceneBoundary.jsx';
import { useSceneSupport } from './useSceneSupport.js';
import IntroStill from './IntroStill.jsx';

const StadiumScene = lazy(() => import('./StadiumScene.jsx'));

export default function CinematicIntro() {
  const { interactive } = useSceneSupport();
  const label = interactive
    ? 'Animated 3D cricket stadium under floodlights'
    : 'Stylised cricket stadium under floodlights';

  return (
    <div
      className="broadcast-frame relative aspect-[4/3] w-full overflow-hidden sm:aspect-[16/10] lg:aspect-[4/3]"
      data-testid="cinematic-intro"
      data-mode={interactive ? 'animated' : 'still'}
      role="img"
      aria-label={label}
    >
      <div className="absolute inset-0" aria-hidden="true">
        {interactive ? (
          <SceneBoundary fallback={<IntroStill />}>
            <Suspense fallback={<IntroStill />}>
              <StadiumScene />
            </Suspense>
          </SceneBoundary>
        ) : (
          <IntroStill />
        )}
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-india-navy via-india-navy/15 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-india-blue-bright/70 to-transparent"
      />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 sm:p-5">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-broadcast text-india-saffron">
            Broadcast view
          </p>
          <p className="mt-1 font-display text-xl font-bold uppercase leading-none tracking-wide text-white sm:text-2xl">
            Under the lights
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-sm">
          <span className="live-dot" aria-hidden="true" />
          {interactive ? 'Live 3D' : 'Static view'}
        </span>
      </div>
    </div>
  );
}
