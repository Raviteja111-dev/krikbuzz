import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, Trophy } from 'lucide-react';
import { getTournaments } from '../services/api.js';

export default function TournamentsPage() {
  const [status, setStatus] = useState('loading');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    getTournaments(controller.signal)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setStatus('ready');
      })
      .catch((loadError) => {
        if (cancelled || loadError?.name === 'AbortError') return;
        setError(loadError?.message || 'Unable to load tournaments right now.');
        setStatus('error');
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  const tournaments = Array.isArray(data?.tournaments) ? data.tournaments : [];
  const providerStandings = data?.provider_standings;

  return (
    <section className="container-page py-8 sm:py-12" aria-labelledby="tournaments-heading">
      <div className="flex items-center gap-2">
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-india-blue/[0.08] text-india-blue ring-1 ring-inset ring-india-blue/15">
          <Trophy className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <p className="eyebrow">Series and points tables</p>
          <h1 id="tournaments-heading" className="section-title mt-1 text-3xl">
            Tournaments
          </h1>
        </div>
      </div>

      {providerStandings && providerStandings.available === false ? (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            Official provider standings are unavailable: {providerStandings.reason}
          </p>
        </div>
      ) : null}

      {status === 'loading' ? (
        <div className="card mt-6 p-6" role="status">
          Loading tournaments...
        </div>
      ) : null}
      {status === 'error' ? (
        <div className="card mt-6 p-6" role="alert">
          <p className="text-sm text-rose-600">{error}</p>
        </div>
      ) : null}
      {status === 'ready' && tournaments.length === 0 ? (
        <div className="card mt-6 p-6 text-sm text-slate-500">
          No tournaments have stored matches yet. Series appear here as soon as matches are synced or simulated.
        </div>
      ) : null}

      {tournaments.length > 0 ? (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {tournaments.map((tournament) => (
            <li key={tournament.id}>
              <article className="card-elevated flex h-full flex-col p-5" data-testid={`tournament-${tournament.id}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="badge-sim">
                    {tournament.source === 'simulated' ? 'Simulated series' : tournament.provider || 'Provider series'}
                  </span>
                  {tournament.match_type ? (
                    <span className="badge">{String(tournament.match_type).toUpperCase()}</span>
                  ) : null}
                </div>
                <h2 className="mt-3 font-display text-2xl font-bold uppercase leading-tight tracking-wide text-slate-900">
                  {tournament.name}
                </h2>
                <p className="mt-2 text-sm text-slate-500">
                  {tournament.counts?.matches ?? 0} match{tournament.counts?.matches === 1 ? '' : 'es'} -{' '}
                  {tournament.counts?.completed ?? 0} completed - {tournament.counts?.live ?? 0} live -{' '}
                  {tournament.counts?.upcoming ?? 0} upcoming
                </p>
                <p className="mt-2 text-xs text-slate-400">
                  Points table calculated from stored completed matches; not official standings.
                </p>
                <Link
                  to={`/tournaments/${encodeURIComponent(tournament.id)}`}
                  className="btn-secondary mt-4 self-start px-3 py-2 text-xs"
                >
                  View points table
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </article>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
