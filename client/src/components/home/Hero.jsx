import { ChevronRight } from 'lucide-react';
import CinematicIntro from '../intro3d/CinematicIntro.jsx';

export default function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-white/10 bg-stadium-light">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-pitch-grid bg-grid opacity-40 [mask-image:radial-gradient(70%_70%_at_50%_20%,black,transparent)]"
      />

      <div className="container-page relative py-12 sm:py-16 lg:py-24">
        <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12">
          <div className="animate-rise">
            <p className="eyebrow inline-flex items-center gap-2">
              <span className="live-dot" aria-hidden="true" />
              Real-time cricket match centre
            </p>

            <h1 className="mt-5 max-w-4xl font-display text-5xl font-extrabold uppercase leading-[0.92] tracking-wide text-white sm:text-6xl lg:text-7xl">
              Every ball. Every second.{' '}
              <span className="text-glow text-pitch-400">Live.</span>
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Follow the match ball by ball, call the next over, talk with fans and ask the match
              anything — all on one screen built for your phone.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <a href="/#match-centre" className="btn-primary">
                Open match centre
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a href="/#features" className="btn-secondary">
                See what&apos;s inside
              </a>
            </div>

            <dl className="mt-10 grid max-w-2xl grid-cols-1 gap-3 text-sm sm:grid-cols-3">
              <div className="stat-tile">
                <dt className="text-[11px] uppercase tracking-broadcast text-slate-500">Feed</dt>
                <dd className="mt-1 font-semibold text-slate-100">Ball by ball, in order</dd>
              </div>
              <div className="stat-tile">
                <dt className="text-[11px] uppercase tracking-broadcast text-slate-500">
                  Reconnect
                </dt>
                <dd className="mt-1 font-semibold text-slate-100">Replay every missed ball</dd>
              </div>
              <div className="stat-tile">
                <dt className="text-[11px] uppercase tracking-broadcast text-slate-500">AI</dt>
                <dd className="mt-1 font-semibold text-slate-100">Grounded in match data</dd>
              </div>
            </dl>
          </div>

          <div className="mx-auto w-full max-w-xl animate-rise [animation-delay:120ms] lg:max-w-none">
            <CinematicIntro />
          </div>
        </div>
      </div>
    </section>
  );
}
