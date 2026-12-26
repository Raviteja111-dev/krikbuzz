import { AlertTriangle, Clock3, Database, RefreshCw } from 'lucide-react';
import { formatExternalDateTime } from '../../utils/externalFormat.js';

export function CricketDataSourceBadge({ className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-india-blue/20 bg-india-blue/[0.07] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-india-blue ${className}`.trim()}
    >
      <Database className="h-3 w-3" aria-hidden="true" />
      CricketData API
    </span>
  );
}

export function ExternalSourceBadge({ provider, className = '' }) {
  const name =
    provider?.active_provider_name ||
    (provider?.provider === 'opencricket' ? 'OpenCricket API' : 'CricketData API');
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-india-blue/20 bg-india-blue/[0.07] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-india-blue ${className}`.trim()}
    >
      <Database className="h-3 w-3" aria-hidden="true" />
      {name}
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
            <h3 className="text-base font-bold text-slate-900">CricketData API is unavailable</h3>
            <p className="mt-1.5 max-w-2xl text-sm text-slate-500">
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
    const cricketDataQuota =
      (provider?.active_provider ?? provider?.provider ?? 'cricketdata') === 'cricketdata';
    return (
      <div
        className="mt-6 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3.5 text-sm text-amber-900"
        role="status"
      >
        <p className="flex flex-wrap items-center gap-2 font-bold">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
          {cricketDataQuota
            ? 'Free CricketData API quota exhausted for today'
            : 'Free OpenCricket API quota exhausted'}
          {quota ? (
            <span className="rounded-full bg-white/80 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
              {quota.used}/{quota.limit} hits
            </span>
          ) : null}
        </p>
        <p className="mt-1 text-xs text-amber-800/80">
          No further requests will be sent to this provider until its quota resets.
          Cached scores are shown where available.
        </p>
      </div>
    );
  }

  if (status === 'unavailable') {
    return (
      <div
        className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3.5 text-sm text-rose-900"
        role="status"
      >
        <p className="flex items-center gap-2 font-bold">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          CricketData API is temporarily unavailable
        </p>
        <p className="mt-1 text-xs text-rose-800/80">
          The provider could not be reached. Cached real match data is shown if it exists.
        </p>
      </div>
    );
  }

  if (stale || status === 'stale') {
    return (
      <p className="mt-3 flex items-center gap-1.5 text-xs text-amber-700" role="status">
        <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
        Real match data is temporarily stale — last updated{' '}
        {formatExternalDateTime(provider?.last_sync_at)}.
      </p>
    );
  }

  return null;
}
