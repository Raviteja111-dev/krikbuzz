import { Component, Suspense, lazy, useEffect, useState } from 'react';
import { hasWebGLSupport, prefersReducedMotion } from './introSupport.js';
import IntroStill from './IntroStill.jsx';

const StadiumScene = lazy(() => import('./StadiumScene.jsx'));

class SceneErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

export default function CinematicIntro() {
  const [reducedMotion, setReducedMotion] = useState(prefersReducedMotion);
  const [webgl, setWebgl] = useState(hasWebGLSupport);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = (event) => setReducedMotion(event.matches);
    setReducedMotion(query.matches);
    if (typeof query.addEventListener === 'function') {
      query.addEventListener('change', update);
      return () => query.removeEventListener('change', update);
    }
    return undefined;
  }, []);

  const interactive = webgl && !reducedMotion;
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
          <SceneErrorBoundary fallback={<IntroStill />}>
            <Suspense fallback={<IntroStill />}>
              <StadiumScene />
            </Suspense>
          </SceneErrorBoundary>
        ) : (
          <IntroStill />
        )}
      </div>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-night-975 via-night-975/10 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-pitch-400/70 to-transparent"
      />

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 p-4 sm:p-5">
        <div>
          <p className="eyebrow">Broadcast view</p>
          <p className="mt-1 font-display text-xl font-bold uppercase leading-none tracking-wide text-white sm:text-2xl">
            Under the lights
          </p>
        </div>
        <span className="badge-sim shrink-0">
          <span className="live-dot" aria-hidden="true" />
          {interactive ? 'Live 3D' : 'Static view'}
        </span>
      </div>
    </div>
  );
}
