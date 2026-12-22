import { RefreshCw, Wifi, WifiOff } from 'lucide-react';

export default function ServiceStatus({ health }) {
  const status = health?.status ?? 'loading';
  const message =
    status === 'online'
      ? 'API connected — the Krikbuzz backend is responding.'
      : status === 'offline'
        ? health?.message || 'Unable to reach the Krikbuzz server.'
        : 'Checking the Krikbuzz API…';

  const iconWrapClass =
    status === 'online'
      ? 'bg-pitch-500/10 text-pitch-400 ring-pitch-500/20'
      : status === 'offline'
        ? 'bg-rose-500/10 text-rose-300 ring-rose-500/20'
        : 'bg-amber-400/10 text-amber-300 ring-amber-400/20';

  return (
    <section aria-labelledby="status-heading" className="container-page pb-16">
      <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-start gap-3">
          <span
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset ${iconWrapClass}`}
          >
            {status === 'online' ? (
              <Wifi className="h-5 w-5" aria-hidden="true" />
            ) : status === 'offline' ? (
              <WifiOff className="h-5 w-5" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-5 w-5 animate-spin" aria-hidden="true" />
            )}
          </span>
          <div>
            <h2 id="status-heading" className="text-sm font-semibold text-white">
              Service status
            </h2>
            <p className="mt-1 text-sm text-slate-300" role="status" aria-live="polite">
              {message}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {health?.checkedAt
                ? `Last checked at ${health.checkedAt.toLocaleTimeString()}`
                : 'Contacting the server…'}
            </p>
          </div>
        </div>

        {status === 'offline' ? (
          <button
            type="button"
            onClick={() => health.retry()}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-sm font-semibold text-slate-100 transition hover:border-pitch-500/40 hover:bg-white/10"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
        ) : null}
      </div>
    </section>
  );
}
