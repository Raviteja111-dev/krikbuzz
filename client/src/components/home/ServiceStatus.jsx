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
      ? 'bg-emerald-50 text-emerald-600 ring-emerald-200'
      : status === 'offline'
        ? 'bg-rose-50 text-rose-600 ring-rose-200'
        : 'bg-amber-50 text-amber-600 ring-amber-200';

  return (
    <section aria-labelledby="status-heading" className="container-page pb-16">
      <div className="flex flex-col gap-4 rounded-2xl border border-india-line bg-white p-5 shadow-panel sm:flex-row sm:items-center sm:justify-between sm:p-6">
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
            <h2 id="status-heading" className="text-sm font-bold text-slate-900">
              Service status
            </h2>
            <p className="mt-1 text-sm text-slate-600" role="status" aria-live="polite">
              {message}
            </p>
            <p className="mt-1 text-xs text-slate-400">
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
            className="btn-secondary shrink-0"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </button>
        ) : null}
      </div>
    </section>
  );
}
