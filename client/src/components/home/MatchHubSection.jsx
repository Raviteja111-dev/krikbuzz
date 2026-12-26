import { useMemo, useState } from 'react';
import { CircleDot, RefreshCw, Radio } from 'lucide-react';
import { useMatches } from '../../hooks/useMatches.js';
import { MatchScoreboardPlaceholder } from './MatchScoreboard.jsx';
import MatchCard from '../match/MatchCard.jsx';

const FILTERS = [
  { value: 'all', label: 'All', status: null },
  { value: 'live', label: 'Live', status: 'live' },
  { value: 'upcoming', label: 'Upcoming', status: 'upcoming' },
  { value: 'completed', label: 'Completed', status: 'completed' },
];

export default function MatchHubSection() {
  const { status, matches, error, stale, offline, retry } = useMatches();
  const [filter, setFilter] = useState('all');

  const counts = useMemo(() => {
    const result = { all: matches.length, live: 0, upcoming: 0, completed: 0 };
    for (const match of matches) {
      if (match.status === 'live') result.live += 1;
      else if (match.status === 'upcoming') result.upcoming += 1;
      else if (match.status === 'completed') result.completed += 1;
    }
    return result;
  }, [matches]);

  const activeFilter = FILTERS.find((item) => item.value === filter) ?? FILTERS[0];
  const visibleMatches = activeFilter.status
    ? matches.filter((match) => match.status === activeFilter.status)
    : matches;

  return (
    <section
      id="match-centre"
      aria-labelledby="match-centre-heading"
      className="container-page scroll-mt-24 py-12 sm:py-16"
    >
      <div className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="h-1 w-6 rounded-full bg-india-blue" aria-hidden="true" />
            <p className="eyebrow">Match centre</p>
          </div>
          <h2 id="match-centre-heading" className="section-title mt-2">
            Live matches
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-500">
            Every fixture on the air — live scores, recent deliveries and a full match room for
            each game.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="badge-sim border-amber-200 bg-amber-50 text-amber-800">
            <Radio className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
            Simulated demo data
          </span>
          {status === 'ready' ? (
            <span className="metric text-xs text-slate-500">
              {counts.live} live · {counts.upcoming} upcoming · {counts.completed} completed
            </span>
          ) : null}
        </div>
      </div>

      {status === 'ready' && matches.length > 0 ? (
        <div
          className="no-scrollbar mt-6 flex gap-1 overflow-x-auto rounded-xl border border-india-line bg-white p-1 shadow-sm sm:inline-flex"
          role="group"
          aria-label="Filter matches by status"
        >
          {FILTERS.map((item) => (
            <button
              key={item.value}
              type="button"
              aria-pressed={filter === item.value}
              onClick={() => setFilter(item.value)}
              className={`inline-flex shrink-0 items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-bold uppercase tracking-wide transition ${
                filter === item.value
                  ? 'bg-india-blue text-white shadow-sm shadow-india-blue/25'
                  : 'text-slate-500 hover:bg-india-blue/5 hover:text-india-blue'
              }`}
            >
              {item.label}
              <span
                className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                  filter === item.value
                    ? 'bg-white/20 text-white'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {counts[item.value]}
              </span>
            </button>
          ))}
        </div>
      ) : null}

      {status === 'loading' ? <MatchScoreboardPlaceholder /> : null}

      {status === 'error' ? (
        <div className="card mt-6 p-6 sm:p-8" role="alert">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-base font-bold text-slate-900">Unable to load the match centre</h3>
              <p className="mt-1.5 text-sm text-slate-500">
                {error || 'The live scorecard could not be loaded right now.'}
              </p>
            </div>
            <button type="button" onClick={retry} className="btn-secondary shrink-0">
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Retry
            </button>
          </div>
        </div>
      ) : null}

      {status === 'ready' && matches.length === 0 ? (
        <div className="card mt-6 p-6 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-india-blue/[0.07] text-india-blue ring-1 ring-inset ring-india-blue/15">
              <CircleDot className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900">No live match on the air yet</h3>
              <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-500">
                Fixtures will appear here as soon as the ball-by-ball simulator is online. Nothing
                on this page is mocked or pre-filled — this space stays empty until real deliveries
                are being committed.
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {status === 'ready' && matches.length > 0 ? (
        visibleMatches.length > 0 ? (
          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {visibleMatches.map((match) => (
              <MatchCard key={match.id} match={match} />
            ))}
          </div>
        ) : (
          <div className="card mt-6 p-6 sm:p-8">
            <h3 className="text-base font-bold text-slate-900">
              No {activeFilter.label.toLowerCase()} matches right now
            </h3>
            <p className="mt-1.5 text-sm text-slate-500">
              Switch to another filter to see the rest of the fixture list.
            </p>
            <button type="button" onClick={() => setFilter('all')} className="btn-secondary mt-4">
              Show all matches
            </button>
          </div>
        )
      ) : null}

      {status === 'ready' && stale ? (
        <p className="mt-3 text-xs text-amber-700" role="status">
          {offline
            ? 'You are offline — showing the last saved scorecard from this device.'
            : 'Live updates are temporarily delayed — showing the last scorecard received.'}
        </p>
      ) : null}
    </section>
  );
}
