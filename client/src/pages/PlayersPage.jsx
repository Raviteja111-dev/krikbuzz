import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeftRight, Search, UserRound } from 'lucide-react';
import { comparePlayers, getPlayers } from '../services/api.js';

function formatValue(value, suffix = '') {
  if (value === null || value === undefined) return 'Unavailable';
  if (typeof value === 'number') {
    return Number.isInteger(value) ? `${value}${suffix}` : `${value.toFixed(2)}${suffix}`;
  }
  return String(value);
}

export default function PlayersPage() {
  const [query, setQuery] = useState('');
  const [players, setPlayers] = useState([]);
  const [sourceNote, setSourceNote] = useState('');
  const [listStatus, setListStatus] = useState('loading');
  const [listError, setListError] = useState(null);
  const [playerA, setPlayerA] = useState('');
  const [playerB, setPlayerB] = useState('');
  const [compareStatus, setCompareStatus] = useState('idle');
  const [comparison, setComparison] = useState(null);
  const [compareError, setCompareError] = useState(null);

  const loadPlayers = useCallback(async (search = '') => {
    setListStatus('loading');
    setListError(null);
    try {
      const data = await getPlayers(search);
      setPlayers(Array.isArray(data?.players) ? data.players : []);
      setSourceNote(data?.source_note ?? '');
      setListStatus('ready');
    } catch (error) {
      setListError(error?.message || 'Unable to load stored players right now.');
      setPlayers([]);
      setListStatus('error');
    }
  }, []);

  useEffect(() => {
    loadPlayers('');
  }, [loadPlayers]);

  function handleSearch(event) {
    event.preventDefault();
    loadPlayers(query);
  }

  async function handleCompare(event) {
    event.preventDefault();
    const a = playerA.trim();
    const b = playerB.trim();
    if (!a || !b) return;
    setCompareStatus('loading');
    setCompareError(null);
    setComparison(null);
    try {
      const data = await comparePlayers(a, b);
      setComparison(data);
      setCompareStatus('ready');
    } catch (error) {
      setCompareError(error?.message || 'Unable to compare those players right now.');
      setCompareStatus('error');
    }
  }

  return (
    <section className="container-page py-8 sm:py-12" aria-labelledby="players-heading">
      <p className="eyebrow">Stored scorecard profiles</p>
      <h1 id="players-heading" className="section-title mt-2">
        Players
      </h1>
      <p className="mt-3 max-w-3xl text-sm text-slate-500">
        Profiles and comparisons are aggregated only from scorecards and deliveries stored by Krikbuzz.
        Official career metadata is not fabricated when providers do not supply it.
      </p>

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="card p-5 sm:p-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-india-blue/[0.08] text-india-blue ring-1 ring-inset ring-india-blue/15">
              <Search className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="font-display text-xl font-extrabold uppercase tracking-wide text-india-navy">
              Search players
            </h2>
          </div>
          <form onSubmit={handleSearch} className="mt-3 flex flex-wrap gap-2">
            <label htmlFor="player-search" className="sr-only">
              Search players
            </label>
            <input
              id="player-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by player name..."
              className="input-light min-w-0 flex-1"
            />
            <button type="submit" className="btn-primary px-4 py-2">
              Search
            </button>
          </form>
          {sourceNote ? <p className="mt-3 text-xs text-slate-400">{sourceNote}</p> : null}

          {listStatus === 'loading' ? (
            <p className="mt-4 text-sm text-slate-500" role="status">
              Loading stored players...
            </p>
          ) : null}
          {listStatus === 'error' ? (
            <p className="mt-4 text-sm text-rose-600" role="alert">
              {listError}
            </p>
          ) : null}
          {listStatus === 'ready' && players.length === 0 ? (
            <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-500">
              No stored player records match this search yet.
            </p>
          ) : null}
          {players.length > 0 ? (
            <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200" aria-label="Stored players">
              {players.map((player) => (
                <li key={player.name} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-3">
                  <div className="min-w-0">
                    <Link
                      to={`/players/${encodeURIComponent(player.name)}`}
                      className="font-semibold text-slate-900 hover:text-india-blue"
                    >
                      {player.name}
                    </Link>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {player.matches} match{player.matches === 1 ? '' : 'es'}
                      {player.teams?.length ? ` - ${player.teams.join(', ')}` : ''}
                      {player.sources?.length ? ` - ${player.sources.join(' + ')}` : ''}
                    </p>
                  </div>
                  <Link
                    to={`/players/${encodeURIComponent(player.name)}`}
                    className="btn-secondary px-3 py-1.5 text-xs"
                  >
                    <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                    Profile
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <div className="card p-5 sm:p-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 ring-1 ring-inset ring-indigo-100">
              <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
            </span>
            <h2 className="font-display text-xl font-extrabold uppercase tracking-wide text-india-navy">
              Compare players
            </h2>
          </div>
          <form onSubmit={handleCompare} className="mt-3 space-y-3">
            <div>
              <label htmlFor="compare-player-a" className="text-xs font-semibold text-slate-600">
                Player A
              </label>
              <input
                id="compare-player-a"
                type="text"
                value={playerA}
                maxLength={80}
                onChange={(event) => setPlayerA(event.target.value)}
                placeholder="First player name"
                className="input-light mt-1"
              />
            </div>
            <div>
              <label htmlFor="compare-player-b" className="text-xs font-semibold text-slate-600">
                Player B
              </label>
              <input
                id="compare-player-b"
                type="text"
                value={playerB}
                maxLength={80}
                onChange={(event) => setPlayerB(event.target.value)}
                placeholder="Second player name"
                className="input-light mt-1"
              />
            </div>
            <button
              type="submit"
              disabled={compareStatus === 'loading' || !playerA.trim() || !playerB.trim()}
              className="btn-primary px-4 py-2"
            >
              {compareStatus === 'loading' ? 'Comparing...' : 'Compare'}
            </button>
          </form>

          {compareError ? (
            <p className="mt-4 text-sm text-rose-600" role="alert">
              {compareError}
            </p>
          ) : null}
          {comparison ? (
            <div className="mt-4">
              {comparison.available ? (
                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table aria-label="Player comparison" className="w-full min-w-[22rem] text-left text-sm">
                    <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                      <tr>
                        <th scope="col" className="px-3 py-2 font-semibold">Metric</th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">
                          {comparison.player_a?.name}
                        </th>
                        <th scope="col" className="px-3 py-2 text-right font-semibold">
                          {comparison.player_b?.name}
                        </th>
                        <th scope="col" className="px-3 py-2 font-semibold">Better</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {comparison.comparison.map((row) => (
                        <tr key={row.key}>
                          <td className="px-3 py-2 font-medium text-slate-700">{row.label}</td>
                          <td
                            className={`px-3 py-2 text-right font-mono ${
                              row.winner === 'a' ? 'font-bold text-emerald-700' : 'text-slate-700'
                            }`}
                          >
                            {formatValue(row.a)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono ${
                              row.winner === 'b' ? 'font-bold text-emerald-700' : 'text-slate-700'
                            }`}
                          >
                            {formatValue(row.b)}
                          </td>
                          <td className="px-3 py-2 text-xs text-slate-600">
                            {row.winner === 'a'
                              ? comparison.player_a?.name
                              : row.winner === 'b'
                                ? comparison.player_b?.name
                                : row.winner === 'tie'
                                  ? 'Tie'
                                  : 'Unavailable'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-800">
                  Comparison unavailable: no stored records found for{' '}
                  {(comparison.missing ?? []).join(', ') || 'one or both players'}.
                </p>
              )}
              {Array.isArray(comparison.notes) && comparison.notes.length > 0 ? (
                <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-slate-400">
                  {comparison.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
