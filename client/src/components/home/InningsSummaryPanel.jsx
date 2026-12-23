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
      <div className="flex items-center gap-2">
        <Newspaper className="h-4 w-4 text-amber-300" aria-hidden="true" />
        <h3 className="text-base font-semibold text-white">Innings summaries</h3>
      </div>

      {loading && summaries.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">Loading innings summaries…</p>
      ) : null}

      {error ? (
        <p className="mt-3 text-sm text-amber-200" role="alert">
          {error}
        </p>
      ) : null}

      {!loading && !error && summaries.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">
          Innings summaries appear here as soon as an innings ends.
        </p>
      ) : null}

      {summaries.map((item) => (
        <article
          key={summaryKey(item)}
          aria-label={`Innings ${item.innings} summary`}
          className="mt-4 rounded-xl border border-white/5 bg-white/[0.03] p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-semibold text-white">
              Game {item.game_no} · Innings {item.innings}
            </h4>
            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[11px] uppercase tracking-wide text-slate-400">
              {item.generation_source === 'gemini' ? 'AI summary' : 'Template summary'}
            </span>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-slate-300">{item.summary}</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-400">
            {(item.highlights ?? []).map((highlight, index) => (
              <li key={`${summaryKey(item)}-${index}`}>{highlight}</li>
            ))}
          </ul>
        </article>
      ))}
    </div>
  );
}
