import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { getTournament } from '../services/api.js';

function matchPath(match) {
  const base = match.source === 'simulated' ? '/match/' : '/external-match/';
  return match.id ? `${base}${encodeURIComponent(match.id)}` : null;
}

function StandingsTable({ standings, qualificationPlaces, label }) {
  if (!Array.isArray(standings) || standings.length === 0) {
    return (
      <p className="mt-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
        No completed league matches are stored yet, so a points table cannot be calculated.
      </p>
    );
  }
  return (
    <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
      <table aria-label={label} className="w-full min-w-[36rem] text-left text-sm">
        <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
          <tr>
            <th scope="col" className="px-3 py-2 font-semibold">Pos</th>
            <th scope="col" className="px-3 py-2 font-semibold">Team</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">P</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">W</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">L</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">T/NR</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">Pts</th>
            <th scope="col" className="px-3 py-2 text-right font-semibold">NRR</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {standings.map((row) => (
            <tr
              key={row.team}
              className={row.qualifies ? 'bg-emerald-50/40' : undefined}
            >
              <td className="px-3 py-2 font-mono font-semibold">{row.position}</td>
              <td className="px-3 py-2 font-semibold text-slate-900">
                {row.team}
                {row.qualifies ? (
                  <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                    Q
                  </span>
                ) : null}
              </td>
              <td className="px-3 py-2 text-right">{row.played}</td>
              <td className="px-3 py-2 text-right">{row.won}</td>
              <td className="px-3 py-2 text-right">{row.lost}</td>
              <td className="px-3 py-2 text-right">
                {row.tied ?? 0}/{row.no_result ?? 0}
              </td>
              <td className="px-3 py-2 text-right font-bold text-slate-900">{row.points}</td>
              <td className="px-3 py-2 text-right font-mono">{row.nrr_display ?? '-'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {qualificationPlaces ? (
        <p className="border-t border-slate-100 px-3 py-2 text-xs text-slate-400">
          Top {qualificationPlaces} qualify for the next stage (calculated from stored matches).
        </p>
      ) : null}
    </div>
  );
}

function MatchList({ title, matches, emptyLabel }) {
  return (
    <article className="card p-5">
      <h2 className="font-display text-xl font-bold uppercase tracking-wide text-india-navy">
        {title}
      </h2>
      {!Array.isArray(matches) || matches.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">{emptyLabel}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {matches.map((match, index) => {
            const path = matchPath(match);
            return (
              <li
                key={`${match.id ?? index}-${index}`}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {path ? (
                    <Link to={path} className="font-semibold text-slate-900 hover:text-india-blue">
                      {match.name || `${match.team1} vs ${match.team2}`}
                    </Link>
                  ) : (
                    <span className="font-semibold text-slate-900">
                      {match.name || `${match.team1} vs ${match.team2}`}
                    </span>
                  )}
                  <span className="text-xs uppercase tracking-wide text-slate-500">
                    {match.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">
                  {match.team1}
                  {match.team2 ? ` vs ${match.team2}` : ''}
                  {match.venue ? ` - ${match.venue}` : ''}
                  {match.date ? ` - ${String(match.date).slice(0, 10)}` : ''}
                </p>
                {match.result || match.provider_status ? (
                  <p className="mt-1 text-xs font-medium text-emerald-700">
                    {match.result || match.provider_status}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </article>
  );
}

export default function TournamentDetailPage() {
  const { id } = useParams();
  const [status, setStatus] = useState('loading');
  const [tournament, setTournament] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setStatus('loading');
    getTournament(id, controller.signal)
      .then((data) => {
        if (cancelled) return;
        setTournament(data);
        setStatus('ready');
      })
      .catch((loadError) => {
        if (cancelled || loadError?.name === 'AbortError') return;
        if (loadError?.status === 404) {
          setStatus('not-found');
          return;
        }
        setError(loadError?.message || 'Unable to load this tournament.');
        setStatus('error');
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [id]);

  return (
    <section className="container-page py-8 sm:py-12" aria-labelledby="tournament-detail-heading">
      <Link to="/tournaments" className="btn-ghost -ml-3">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All tournaments
      </Link>

      {status === 'loading' ? (
        <div className="card mt-4 p-6" role="status">
          Loading tournament...
        </div>
      ) : null}
      {status === 'not-found' ? (
        <div className="card mt-4 p-6">
          <h1 id="tournament-detail-heading" className="section-title text-2xl">
            Tournament not found
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            No stored series matches this tournament id.
          </p>
        </div>
      ) : null}
      {status === 'error' ? (
        <div className="card mt-4 p-6" role="alert">
          <p className="text-sm text-rose-600">{error}</p>
        </div>
      ) : null}

      {status === 'ready' && tournament ? (
        <>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="eyebrow">
                {tournament.source === 'simulated'
                  ? 'Simulated series'
                  : tournament.provider || 'Provider series'}
              </p>
              <h1 id="tournament-detail-heading" className="section-title mt-1">
                {tournament.name}
              </h1>
              <p className="mt-2 text-sm text-slate-500">
                {tournament.counts?.matches ?? 0} matches - {tournament.counts?.completed ?? 0} completed -{' '}
                {tournament.counts?.fixtures ?? 0} fixtures - {tournament.counts?.knockouts ?? 0} knockout
                {tournament.counts?.knockouts === 1 ? '' : 's'}
              </p>
            </div>
            <span className="badge">Calculated table - not official</span>
          </div>

          <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p>{tournament.source_note}</p>
              <p className="mt-1 text-xs text-amber-700">
                Points rules: win {tournament.rules?.win ?? 2}, tie {tournament.rules?.tie ?? 1}, no result{' '}
                {tournament.rules?.no_result ?? 1}, abandoned {tournament.rules?.abandoned ?? 1}.
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-5">
            {(tournament.groups ?? []).map((group) => (
              <article key={group.id} className="card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-bold uppercase tracking-wide text-india-navy">
                    {group.name} points table
                  </h2>
                  <span className="text-xs text-slate-400">
                    {group.completed_matches} completed match{group.completed_matches === 1 ? '' : 'es'}
                  </span>
                </div>
                <StandingsTable
                  standings={group.standings ?? tournament.standings}
                  qualificationPlaces={group.qualification_places ?? tournament.qualification_places}
                  label={`${group.name} points table`}
                />
              </article>
            ))}

            <div className="grid gap-5 lg:grid-cols-2">
              <MatchList
                title="Fixtures"
                matches={tournament.fixtures}
                emptyLabel="No upcoming or live fixtures are stored for this series."
              />
              <MatchList
                title="Completed matches"
                matches={tournament.completed_matches}
                emptyLabel="No completed matches are stored for this series yet."
              />
            </div>

            <MatchList
              title="Knockouts"
              matches={tournament.knockouts}
              emptyLabel="No knockout fixtures are stored for this series."
            />
          </div>
        </>
      ) : null}
    </section>
  );
}
