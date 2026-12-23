import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, CircleDot, RefreshCw, Trophy } from 'lucide-react';
import { useExternalMatches } from '../../hooks/useExternalMatches.js';
import { formatMatchStatus } from '../../utils/format.js';
import {
  externalProviderIsUnavailable,
  externalScoreLabel,
  formatExternalDateTime,
} from '../../utils/externalFormat.js';
import {
  CricketDataSourceBadge,
  ExternalProviderNotice,
} from './ExternalProviderNotice.jsx';

function statusBadgeClass(status) {
  if (status === 'live') return 'badge-live border-pitch-400/30 bg-pitch-500/10 text-pitch-200';
  if (status === 'upcoming') return 'badge border-signal-cyan/25 bg-signal-100/10 text-signal-cyan';
  return 'badge';
}

function ExternalMatchCard({ match }) {
  const scores = Array.isArray(match.score) ? match.score : [];
  const isLive = match.status === 'live';
  return (
    <article
      className="card-elevated flex min-w-0 flex-col overflow-hidden"
      data-testid={`external-match-${match.id}`}
    >
      <div className="relative flex-1 p-5 sm:p-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-signal-cyan/50 to-transparent"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={statusBadgeClass(match.status)}>
            {isLive ? (
              <span className="live-dot h-1.5 w-1.5" aria-hidden="true" />
            ) : match.status === 'upcoming' ? (
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {formatMatchStatus(match.status)}
          </span>
          <CricketDataSourceBadge />
        </div>

        <h3 className="mt-3 font-display text-2xl font-bold uppercase leading-none tracking-wide text-white">
          <Link
            to={`/external-match/${encodeURIComponent(match.id)}`}
            className="transition hover:text-signal-cyan"
          >
            {match.name}
          </Link>
        </h3>

        {match.provider_status ? (
          <p className="mt-2 text-sm text-slate-300">{match.provider_status}</p>
        ) : null}

        <p className="mt-2 text-xs uppercase tracking-wide text-slate-500">
          {match.team1}
          {match.team2 ? ` vs ${match.team2}` : ''}
          {match.match_type ? ` · ${String(match.match_type).toUpperCase()}` : ''}
          {match.venue ? ` · ${match.venue}` : ''}
        </p>

        {scores.length > 0 ? (
          <ul className="mt-4 space-y-2" aria-label={`${match.name} scores`}>
            {scores.map((score, index) => (
              <li
                key={`${score.inning ?? score.team ?? index}-${index}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-100">
                    {score.team || score.inning || 'Innings'}
                  </p>
                  {score.inning && score.team ? (
                    <p className="truncate text-xs text-slate-500">{score.inning}</p>
                  ) : null}
                </div>
                <div className="shrink-0 text-right">
                  <p
                    className="metric text-base font-semibold text-white"
                    aria-label={externalScoreLabel(score)}
                  >
                    {score.runs ?? 0}/{score.wickets ?? 0}
                  </p>
                  <p className="font-mono text-xs text-slate-400">{score.overs ?? '0'} ov</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-slate-400">
            Score not published yet.
          </p>
        )}

        <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
          <span>Last updated {formatExternalDateTime(match.last_provider_sync_at)}</span>
          <span>
            {match.commentary_available
              ? 'Ball-by-ball commentary available'
              : 'Ball-by-ball commentary unavailable'}
          </span>
        </p>
      </div>

      <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-white/[0.015] px-5 py-4 sm:px-6">
        <span className="text-xs text-slate-500">External provider data</span>
        <Link
          to={`/external-match/${encodeURIComponent(match.id)}`}
          className="btn-secondary px-3 py-2 text-xs"
        >
          Open scorecard
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

export default function ExternalMatchesSection() {
  const { status, matches, provider, stale, error, retry } = useExternalMatches();
  const providerStatus = provider?.status ?? null;
  const unavailable = externalProviderIsUnavailable(provider);

  return (
    <section
      id="real-matches"
      aria-labelledby="real-matches-heading"
      className="container-page scroll-mt-20 pb-12 sm:pb-16"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Real cricket data</p>
          <h2 id="real-matches-heading" className="section-title mt-2">
            Live scores from CricketData
          </h2>
        </div>
        <CricketDataSourceBadge />
      </div>

      {status === 'loading' ? (
        <div className="card mt-6 p-6 sm:p-8" role="status" aria-busy="true">
          <div className="flex items-center gap-3">
            <CircleDot className="h-5 w-5 text-signal-cyan" aria-hidden="true" />
            <p className="text-sm text-slate-300">Loading real cricket matches…</p>
          </div>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="card mt-6 p-6 sm:p-8" role="alert">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-semibold text-white">
                Unable to load real cricket matches
              </h3>
              <p className="mt-1.5 text-sm text-slate-400">
                {error || 'CricketData API data could not be loaded right now.'}
              </p>
            </div>
            <button type="button" onClick={retry} className="btn-secondary shrink-0">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry real matches
            </button>
          </div>
        </div>
      ) : null}

      {status === 'ready' ? (
        <>
          <ExternalProviderNotice provider={provider} stale={stale} onRetry={retry} />

          {providerStatus === 'pending' && matches.length === 0 ? (
            <div className="card mt-6 p-6 sm:p-8" role="status">
              <h3 className="text-base font-semibold text-white">
                Waiting for the first CricketData sync
              </h3>
              <p className="mt-1.5 text-sm text-slate-400">
                Matches will appear after the server completes its first provider sync. The demo
                simulator above is separate from this real-data feed.
              </p>
            </div>
          ) : null}

          {!unavailable &&
          providerStatus !== 'pending' &&
          matches.length === 0 ? (
            <div className="card mt-6 p-6 sm:p-8">
              <h3 className="text-base font-semibold text-white">
                No live cricket matches available right now
              </h3>
              <p className="mt-1.5 text-sm text-slate-400">
                {providerStatus === 'quota_exhausted'
                  ? 'No cached real matches were stored before the free daily quota was exhausted.'
                  : 'CricketData did not return any current matches in the latest sync.'}
              </p>
            </div>
          ) : null}

          {!unavailable && matches.length > 0 ? (
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              {matches.map((match) => (
                <ExternalMatchCard key={match.id} match={match} />
              ))}
            </div>
          ) : null}

          {provider?.quota ? (
            <p className="mt-4 text-xs text-slate-500">
              CricketData daily quota: {provider.quota.used}/{provider.quota.limit} hits
              {provider.last_sync_at
                ? ` · Last synced ${formatExternalDateTime(provider.last_sync_at)}`
                : ''}
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
