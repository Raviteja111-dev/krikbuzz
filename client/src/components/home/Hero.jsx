import { ChevronRight } from 'lucide-react';
import CinematicIntro from '../intro3d/CinematicIntro.jsx';

const HERO_STATS = [
  { label: 'Feed', value: 'Ball by ball, in order' },
  { label: 'Reconnect', value: 'Replay every missed ball' },
  { label: 'AI', value: 'Grounded in match data' },
];

export default function Hero() {
  return (
    <section className="hero-stage border-b border-white/10">
      <div className="container-page relative z-10 py-11 sm:py-16 lg:py-20">
        <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-12 xl:gap-16">
          <div className="min-w-0 animate-rise">
            <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.07] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-white/90 backdrop-blur-sm sm:text-[11px]">
              <span className="live-dot h-1.5 w-1.5" aria-hidden="true" />
              Real-time cricket match centre
            </p>

            <h1 className="mt-5 max-w-3xl text-balance font-display text-[2.75rem] font-extrabold uppercase leading-[0.92] tracking-wide text-white xs:text-5xl sm:text-6xl lg:text-7xl">
              Every ball. Every second.{' '}
              <span className="text-glow-saffron text-india-saffron">Live.</span>
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-200 sm:text-lg">
              Follow the match ball by ball, call the next over, talk with fans and ask the match
              anything — all on one screen built for your phone.
            </p>

            <div className="mt-8 flex flex-col gap-3 xs:flex-row xs:flex-wrap xs:items-center">
              <a
                href="/#match-centre"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-india-blue px-5 py-3 text-sm font-bold text-white shadow-[0_18px_44px_-20px_rgba(20,86,160,0.95)] transition duration-200 ease-out-expo hover:border-white/25 hover:bg-india-blue-bright focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-india-navy"
              >
                Open match centre
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </a>
              <a
                href="/#real-matches"
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/[0.06] px-5 py-3 text-sm font-semibold text-white backdrop-blur-sm transition duration-200 ease-out-expo hover:border-white/40 hover:bg-white/[0.12] focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-india-navy"
              >
                Live real scores
              </a>
            </div>

            <dl className="mt-9 grid max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-3">
              {HERO_STATS.map((stat) => (
                <div
                  key={stat.label}
                  className="rounded-xl border border-white/10 bg-white/[0.055] px-4 py-3 backdrop-blur-sm"
                >
                  <dt className="text-[10px] font-bold uppercase tracking-broadcast text-india-saffron/90">
                    {stat.label}
                  </dt>
                  <dd className="mt-1.5 text-sm font-semibold text-white">{stat.value}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="relative mx-auto w-full min-w-0 max-w-xl animate-rise [animation-delay:120ms] lg:max-w-none">
            <div
              aria-hidden="true"
              className="absolute -inset-6 rounded-[2.5rem] bg-india-blue/15 blur-3xl"
            />
            <div className="relative">
              <CinematicIntro />
            </div>
          </div>
        </div>
      </div>
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-india-green/60 to-transparent"
      />
    </section>
  );
}
