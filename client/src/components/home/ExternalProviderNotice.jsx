import { AlertTriangle, Clock3, Database, RefreshCw } from 'lucide-react';
import { formatExternalDateTime } from '../../utils/externalFormat.js';

export function CricketDataSourceBadge({ className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-signal-cyan/30 bg-signal-cyan/10 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-signal-cyan ${className}`}
    >
      <Database className="h-3 w-3" aria-hidden="true" />
      CricketData API
    </span>
  );
}

export function ExternalProviderNotice({ provider, stale = false, onRetry }) {
  const status = provider?.status ?? 'disabled';
  const quota = provider?.quota;

  if (status === 'disabled' || status === 'not_configured') {
    return (
      <div className="card mt-6 p-6 sm:p-8" role="status">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h3 className="text-base font-semibold text-white">CricketData API is unavailable</h3>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
              {status === 'disabled'
                ? 'Real cricket data integration is disabled on this server. The simulated demo match centre remains available above.'
                : 'No CricketData API key is configured on this server, so real match scores cannot be fetched.'}
            </p>
          </div>
          {onRetry ? (
            <button type="button" onClick={onRetry} className="btn-secondary shrink-0">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry real matches
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  if (status === 'quota_exhausted') {
    return (
      <div
        className="mt-6 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-sm text-amber-100"
        role="status"
      >
        <p className="flex items-center gap-2 font-semibold">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          Free CricketData API quota exhausted for today
          {quota ? (
            <span className="font-mono text-xs font-normal text-amber-200/80">
              {quota.used}/{quota.limit} hits
            </span>
          ) : null}
        </p>
        <p className="mt-1 text-xs text-amber-100/80">
          No further provider requests will be sent until the daily quota resets at UTC midnight.
          Cached scores are shown where available.
        </p>
      </div>
    );
  }

  if (status === 'unavailable') {
    return (
      <div
        className="mt-6 rounded-xl border border-rose-400/30 bg-rose-400/10 px-4 py-3 text-sm text-rose-100"
        role="status"
      >
        <p className="flex items-center gap-2 font-semibold">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          CricketData API is temporarily unavailable
        </p>
        <p className="mt-1 text-xs text-rose-100/80">
          The provider could not be reached. Cached real match data is shown if it exists.
        </p>
      </div>
    );
  }

  if (stale || status === 'stale') {
    return (
      <p className="mt-3 flex items-center gap-1.5 text-xs text-amber-200/80" role="status">
        <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
        Real match data is temporarily stale — last updated{' '}
        {formatExternalDateTime(provider?.last_sync_at)}.
      </p>
    );
  }

  return null;
}
