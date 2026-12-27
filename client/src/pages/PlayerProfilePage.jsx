import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, UserRound } from 'lucide-react';
import { getPlayerProfile, getPlayers } from '../services/api.js';

function formatNumber(value, digits = 2) {
  if (value === null || value === undefined) return 'Unavailable';
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(digits) : 'Unavailable';
}

function Stat({ label, value }) {
  return (
    <div className="stat-tile">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 font-mono text-lg font-bold text-slate-900">{value}</dd>
    </div>
  );
}

export default function PlayerProfilePage() {
  const { name } = useParams();
  const [status, setStatus] = useState('loading');
  const [profile, setProfile] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setStatus('loading');
    setError(null);
    getPlayerProfile(name, controller.signal)
      .then((data) => {
        if (cancelled) return;
        setProfile(data);
        setStatus('ready');
      })
      .catch((loadError) => {
        if (cancelled || loadError?.name === 'AbortError') return;
        if (loadError?.status === 404) {
          setProfile(null);
          setStatus('not-found');
          return;
        }
        setError(loadError?.message || 'Unable to load this player profile.');
        setStatus('error');
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [name]);

  const batting = profile?.batting ?? {};
  const bowling = profile?.bowling ?? {};

  return (
    <section className="container-page py-8 sm:py-12" aria-labelledby="player-profile-heading">
      <Link to="/players" className="btn-ghost -ml-3">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        All players
      </Link>

      {status === 'loading' ? (
        <div className="card mt-4 p-6" role="status">
          Loading player profile...
        </div>
      ) : null}

      {status === 'not-found' ? (
        <div className="card mt-4 p-6 sm:p-8">
          <h1 id="player-profile-heading" className="section-title text-2xl">
            Player unavailable
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            No stored scorecard data was found for {name}. Krikbuzz does not fabricate player records.
          </p>
        </div>
      ) : null}

      {status === 'error' ? (
        <div className="card mt-4 p-6" role="alert">
          <p className="text-sm text-rose-600">{error}</p>
        </div>
      ) : null}

      {status === 'ready' && profile ? (
        <>
          <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-india-blue/10 text-india-blue ring-1 ring-inset ring-india-blue/15">
                <UserRound className="h-6 w-6" aria-hidden="true" />
              </span>
              <div>
                <p className="eyebrow">Player profile</p>
                <h1 id="player-profile-heading" className="section-title mt-1">
                  {profile.name}
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  {profile.matches} stored match{profile.matches === 1 ? '' : 'es'}
                  {profile.teams?.length ? ` - ${profile.teams.join(', ')}` : ''}
                  {profile.sources?.length ? ` - ${profile.sources.join(' + ')}` : ''}
                </p>
              </div>
            </div>
            <Link to="/players" className="btn-secondary px-3 py-2 text-xs">
              Compare with another player
            </Link>
          </div>

          <div className="mt-6 grid gap-5 lg:grid-cols-2">
            <article className="card p-5">
              <h2 className="font-display text-xl font-bold uppercase tracking-wide text-india-navy">
                Batting
              </h2>
              <dl className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <Stat label="Innings" value={batting.innings ?? 0} />
                <Stat label="Runs" value={batting.runs ?? 0} />
                <Stat label="Balls" value={batting.balls ?? 0} />
                <Stat label="Strike rate" value={formatNumber(batting.strike_rate)} />
                <Stat label="Average" value={formatNumber(batting.average)} />
                <Stat
                  label="Highest"
                  value={
                    batting.highest_score === null || batting.highest_score === undefined
                      ? 'Unavailable'
                      : `${batting.highest_score}${batting.highest_not_out ? '*' : ''}`
                  }
                />
                <Stat label="Not outs" value={batting.not_outs ?? 0} />
                <Stat label="Fours" value={batting.fours ?? 0} />
                <Stat label="Sixes" value={batting.sixes ?? 0} />
                <Stat label="Fifties" value={batting.fifties ?? 0} />
                <Stat label="Hundreds" value={batting.hundreds ?? 0} />
                <Stat label="Dismissals" value={batting.dismissals ?? 0} />
              </dl>
            </article>

            <article className="card p-5">
              <h2 className="font-display text-xl font-bold uppercase tracking-wide text-india-navy">
                Bowling
              </h2>
              <dl className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                <Stat label="Innings" value={bowling.innings ?? 0} />
                <Stat label="Overs" value={bowling.overs ?? '0.0'} />
                <Stat label="Runs" value={bowling.runs ?? 0} />
                <Stat label="Wickets" value={bowling.wickets ?? 0} />
                <Stat label="Economy" value={formatNumber(bowling.economy)} />
                <Stat label="Average" value={formatNumber(bowling.average)} />
                <Stat label="Maidens" value={bowling.maidens ?? 0} />
                <Stat label="Five-wicket hauls" value={bowling.five_wickets ?? 0} />
                <Stat label="Best" value={bowling.best?.figures ?? 'Unavailable'} />
              </dl>
            </article>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <article className="card p-5">
              <h2 className="font-display text-lg font-bold uppercase tracking-wide text-india-navy">
                Format splits
              </h2>
              {Array.isArray(profile.format_splits) && profile.format_splits.length > 0 ? (
                <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
                  <table aria-label="Format splits" className="w-full min-w-[26rem] text-left text-sm">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-semibold">Format</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Matches</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Runs</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">SR</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Wickets</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">Econ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {profile.format_splits.map((split) => (
                        <tr key={split.format}>
                          <td className="px-3 py-2 font-semibold text-slate-800">{split.format}</td>
                          <td className="px-3 py-2 text-right">{split.matches}</td>
                          <td className="px-3 py-2 text-right">{split.batting?.runs ?? 0}</td>
                          <td className="px-3 py-2 text-right font-mono">
                            {formatNumber(split.batting?.strike_rate)}
                          </td>
                          <td className="px-3 py-2 text-right">{split.bowling?.wickets ?? 0}</td>
                          <td className="px-3 py-2 text-right font-mono">
                            {formatNumber(split.bowling?.economy)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No format splits are available yet.</p>
              )}
            </article>

            <article className="card p-5">
              <h2 className="font-display text-lg font-bold uppercase tracking-wide text-india-navy">
                Recent performances
              </h2>
              {Array.isArray(profile.recent_performances) && profile.recent_performances.length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {profile.recent_performances.slice(0, 5).map((entry, index) => (
                    <li
                      key={`${entry.match_id}-${index}`}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600"
                    >
                      <Link
                        to={
                          entry.source === 'external'
                            ? `/external-match/${encodeURIComponent(entry.match_id)}`
                            : `/match/${encodeURIComponent(entry.match_id)}`
                        }
                        className="font-semibold text-slate-800 hover:text-india-blue"
                      >
                        {entry.match_name || entry.match_id}
                      </Link>
                      <p className="mt-1">
                        {entry.batting
                          ? `${entry.batting.runs} runs (${entry.batting.balls} balls)`
                          : 'Did not bat'}
                        {entry.bowling
                          ? ` | ${entry.bowling.wickets}/${entry.bowling.runs} bowling`
                          : ''}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-3 text-sm text-slate-500">No recent performances are stored.</p>
              )}
            </article>
          </div>

          <div className="card mt-5 p-5 text-xs text-slate-500">
            <p>
              <span className="font-semibold text-slate-700">Career metadata:</span>{' '}
              {profile.metadata?.available
                ? `${profile.metadata.role ?? ''} ${profile.metadata.country ?? ''}`.trim()
                : profile.metadata?.note ||
                  'Career profile metadata is not supplied by connected cricket data providers.'}
            </p>
            {profile.stats_basis ? <p className="mt-2">{profile.stats_basis}</p> : null}
          </div>
        </>
      ) : null}
    </section>
  );
}

export function preloadPlayerNames() {
  return getPlayers('', undefined, 100);
}
