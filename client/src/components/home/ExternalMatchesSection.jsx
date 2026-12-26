import { Link } from 'react-router-dom';
import { ArrowRight, CalendarClock, CircleDot, RefreshCw, Trophy } from 'lucide-react';
import { useExternalMatches } from '../../hooks/useExternalMatches.js';
import { formatMatchStatus } from '../../utils/format.js';
import {
  externalProviderIsUnavailable,
  externalScoreLabel,
  formatExternalDateTime,
} from '../../utils/externalFormat.js';
import TeamBadge from '../match/TeamBadge.jsx';
import {
  CricketDataSourceBadge,
  ExternalSourceBadge,
  ExternalProviderNotice,
} from './ExternalProviderNotice.jsx';

function statusBadgeClass(status) {
  if (status === 'live') return 'badge-live';
  if (status === 'upcoming') {
    return 'inline-flex items-center gap-1.5 rounded-full border border-india-blue/20 bg-india-blue/[0.07] px-3 py-1 text-xs font-bold uppercase tracking-wider text-india-blue';
  }
  return 'inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-100 px-3 py-1 text-xs font-bold uppercase tracking-wider text-slate-600';
}

function matchAccent(status) {
  if (status === 'live') return 'from-rose-500 via-rose-400 to-amber-400';
  if (status === 'upcoming') return 'from-india-blue to-india-blue-bright';
  return 'from-slate-400 to-slate-300';
}

function ExternalMatchCard({ match, provider }) {
  const scores = Array.isArray(match.score) ? match.score : [];
  const isLive = match.status === 'live';
  const matchPath = `/external-match/${encodeURIComponent(match.id)}`;

  return (
    <article
      className="card-elevated flex min-w-0 flex-col overflow-hidden hover:-translate-y-0.5 hover:border-india-blue/35 hover:shadow-lift"
      data-testid={`external-match-${match.id}`}
    >
      <div
        aria-hidden="true"
        className={`h-1 w-full bg-gradient-to-r ${matchAccent(match.status)}`}
      />

      <div className="relative flex-1 p-5 sm:p-6">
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
          <ExternalSourceBadge provider={provider} />
        </div>

        <h3 className="mt-3 font-display text-2xl font-bold uppercase leading-none tracking-wide text-slate-900">
          <Link to={matchPath} className="transition hover:text-india-blue">
            {match.name}
          </Link>
        </h3>

        {match.provider_status ? (
          <p className="mt-2 text-sm font-medium text-slate-600">{match.provider_status}</p>
        ) : null}

        <p className="mt-2 text-xs uppercase tracking-wide text-slate-400">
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
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2.5"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <TeamBadge name={score.team || score.inning || 'Innings'} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900">
                      {score.team || score.inning || 'Innings'}
                    </p>
                    {score.inning && score.team ? (
                      <p className="truncate text-xs text-slate-500">{score.inning}</p>
                    ) : null}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p
                    className="metric text-base font-bold text-slate-900"
                    aria-label={externalScoreLabel(score)}
                  >
                    {score.runs ?? 0}/{score.wickets ?? 0}
                  </p>
                  <p className="font-mono text-xs text-slate-500">{score.overs ?? '0'} ov</p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-sm text-slate-500">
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

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 bg-slate-50/70 px-5 py-3.5 sm:px-6">
        <span className="text-xs text-slate-500">External provider data</span>
        <Link
          to={matchPath}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 shadow-sm transition hover:border-india-blue/50 hover:bg-india-blue/5 hover:text-india-blue"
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
      className="container-page scroll-mt-24 pb-12 sm:pb-16"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-1 w-6 rounded-full bg-india-blue" aria-hidden="true" />
            <p className="eyebrow text-india-blue">Real cricket data</p>
          </div>
          <h2 id="real-matches-heading" className="section-title mt-2">
            Live scores from {provider?.active_provider_name ?? 'CricketData API'}
          </h2>
        </div>
        <ExternalSourceBadge provider={provider} />
      </div>

      {status === 'loading' ? (
        <div className="card mt-6 p-6 sm:p-8" role="status" aria-busy="true">
          <div className="flex items-center gap-3">
            <CircleDot className="h-5 w-5 text-india-blue" aria-hidden="true" />
            <p className="text-sm text-slate-600">Loading real cricket matches…</p>
          </div>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="card mt-6 p-6 sm:p-8" role="alert">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Unable to load real cricket matches
              </h3>
              <p className="mt-1.5 text-sm text-slate-500">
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
              <h3 className="text-base font-bold text-slate-900">
                Waiting for the first CricketData sync
              </h3>
              <p className="mt-1.5 text-sm text-slate-500">
                Matches will appear after the server completes its first provider sync. The demo
                simulator above is separate from this real-data feed.
              </p>
            </div>
          ) : null}

          {!unavailable && providerStatus !== 'pending' && matches.length === 0 ? (
            <div className="card mt-6 p-6 sm:p-8">
              <h3 className="text-base font-bold text-slate-900">
                No live cricket matches available right now
              </h3>
              <p className="mt-1.5 text-sm text-slate-500">
                {providerStatus === 'quota_exhausted'
                  ? 'No cached real matches were stored before the free daily quota was exhausted.'
                  : 'CricketData did not return any current matches in the latest sync.'}
              </p>
            </div>
          ) : null}

          {!unavailable && matches.length > 0 ? (
            <div className="mt-6 grid gap-4 lg:grid-cols-2">
              {matches.map((match) => (
                <ExternalMatchCard key={match.id} match={match} provider={provider} />
              ))}
            </div>
          ) : null}

          {provider?.quota ? (
            <p className="mt-4 text-xs text-slate-500">
              {provider.active_provider_name ?? 'CricketData API'} quota:{' '}
              {provider.quota.used}/{provider.quota.limit} hits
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
