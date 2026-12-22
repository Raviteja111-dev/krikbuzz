import { ChevronRight } from 'lucide-react';

export default function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-white/10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_60%_at_50%_0%,rgba(34,197,94,0.14),transparent_70%)]"
      />

      <div className="container-page relative py-14 sm:py-20 lg:py-24">
        <p className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-pitch-300">
          <span className="h-2 w-2 rounded-full bg-pitch-400 animate-pulse-dot" aria-hidden="true" />
          Real-time cricket match centre
        </p>

        <h1 className="mt-5 max-w-3xl text-4xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
          Every ball. Every second.{' '}
          <span className="text-pitch-400">Live.</span>
        </h1>

        <p className="mt-5 max-w-2xl text-base leading-relaxed text-slate-300 sm:text-lg">
          Follow the match ball by ball, call the next over, talk with fans and ask the match
          anything — all on one screen built for your phone.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <a
            href="/#match-centre"
            className="inline-flex items-center gap-1.5 rounded-xl bg-pitch-500 px-4 py-2.5 text-sm font-semibold text-night-950 shadow-lg shadow-pitch-500/20 transition hover:bg-pitch-400"
          >
            Open match centre
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </a>
          <a
            href="/#features"
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-slate-100 transition hover:border-pitch-500/40 hover:bg-white/10"
          >
            See what&apos;s inside
          </a>
        </div>

        <dl className="mt-10 grid max-w-2xl grid-cols-1 gap-3 text-sm sm:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
            <dt className="text-xs uppercase tracking-wide text-slate-500">Feed</dt>
            <dd className="mt-1 font-semibold text-slate-100">Ball by ball, in order</dd>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
            <dt className="text-xs uppercase tracking-wide text-slate-500">Reconnect</dt>
            <dd className="mt-1 font-semibold text-slate-100">Replay every missed ball</dd>
          </div>
          <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3">
            <dt className="text-xs uppercase tracking-wide text-slate-500">AI</dt>
            <dd className="mt-1 font-semibold text-slate-100">Grounded in match data</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
