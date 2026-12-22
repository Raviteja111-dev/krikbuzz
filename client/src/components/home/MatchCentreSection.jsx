import { CircleDot, Radio } from 'lucide-react';

export default function MatchCentreSection() {
  return (
    <section
      id="match-centre"
      aria-labelledby="match-centre-heading"
      className="container-page scroll-mt-20 py-12 sm:py-16"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-pitch-400">
            Match centre
          </p>
          <h2
            id="match-centre-heading"
            className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl"
          >
            Live matches
          </h2>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-slate-300">
          <Radio className="h-3.5 w-3.5 text-pitch-400" aria-hidden="true" />
          Demo match <code className="text-slate-400">demo</code>
        </span>
      </div>

      <div className="card mt-6 p-6 sm:p-8">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-pitch-500/10 text-pitch-400 ring-1 ring-inset ring-pitch-500/20">
            <CircleDot className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-white">No live match on the air yet</h3>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">
              The demo match will appear here as soon as the ball-by-ball simulator is online.
              Nothing on this page is mocked or pre-filled — this space stays empty until real
              deliveries are being committed.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
