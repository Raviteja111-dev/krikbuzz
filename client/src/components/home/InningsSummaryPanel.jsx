import { useEffect, useMemo, useState } from 'react';
import { Newspaper } from 'lucide-react';
import { getInningsSummaries } from '../../services/api.js';

function summaryKey(item) {
  return `${item.game_no}-${item.innings}`;
}

function mergeSummaries(history, liveSummaries) {
  const map = new Map();
  for (const item of history) {
    if (item) map.set(summaryKey(item), item);
  }
  for (const item of liveSummaries) {
    if (item) map.set(summaryKey(item), item);
  }
  return [...map.values()].sort(
    (left, right) => left.game_no - right.game_no || left.innings - right.innings,
  );
}

export default function InningsSummaryPanel({ matchId, lastSeq = 0, liveSummaries = [] }) {
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!matchId) return undefined;
    const controller = new AbortController();
    setLoading(true);
    getInningsSummaries(matchId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setHistory(Array.isArray(data?.summaries) ? data.summaries : []);
        setError(null);
        setLoading(false);
      })
      .catch((fetchError) => {
        if (controller.signal.aborted || fetchError?.name === 'AbortError') return;
        setError(fetchError?.message || 'Innings summaries are unavailable.');
        setLoading(false);
      });
    return () => controller.abort();
  }, [matchId, lastSeq]);

  const summaries = useMemo(
    () => mergeSummaries(history, liveSummaries),
    [history, liveSummaries],
  );

  return (
    <div className="card mt-4 p-5 sm:p-6">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-india-blue/[0.08] text-india-blue ring-1 ring-inset ring-india-blue/15">
          <Newspaper className="h-4 w-4" aria-hidden="true" />
        </span>
        <div>
          <h3 className="font-display text-xl font-extrabold uppercase leading-none tracking-wide text-india-navy">
            Innings summaries
          </h3>
          <p className="mt-1.5 text-xs text-slate-500">Key moments from each innings</p>
        </div>
      </div>

      {loading && summaries.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">Loading innings summaries…</p>
      ) : null}

      {error ? (
        <p className="mt-3 text-sm text-amber-700" role="alert">
          {error}
        </p>
      ) : null}

      {!loading && !error && summaries.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">
          Innings summaries appear here as soon as an innings ends.
        </p>
      ) : null}

      {summaries.map((item) => (
        <article
          key={summaryKey(item)}
          aria-label={`Innings ${item.innings} summary`}
          className="mt-4 rounded-xl border border-india-line bg-white p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900">
              Game {item.game_no} · Innings {item.innings}
            </h4>
            <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] uppercase tracking-wide text-slate-500">
              {item.generation_source === 'gemini' ? 'AI summary' : 'Template summary'}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.summary}</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-500">
            {(item.highlights ?? []).map((highlight, index) => (
              <li key={`${summaryKey(item)}-${index}`}>{highlight}</li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}
