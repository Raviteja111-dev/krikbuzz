import { useEffect, useState } from 'react';
import { Trophy } from 'lucide-react';
import { getLeaderboard } from '../../services/api.js';

export default function LeaderboardPanel({ matchId, lastSeq = 0, liveLeaderboard = null }) {
  const [leaderboard, setLeaderboard] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!matchId) return undefined;
    const controller = new AbortController();
    getLeaderboard(matchId, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setLeaderboard(Array.isArray(data?.leaderboard) ? data.leaderboard : []);
        setError(null);
      })
      .catch((fetchError) => {
        if (controller.signal.aborted || fetchError?.name === 'AbortError') return;
        setError(fetchError?.message || 'Leaderboard is unavailable.');
      });
    return () => controller.abort();
  }, [matchId, lastSeq]);

  const rows = Array.isArray(liveLeaderboard) ? liveLeaderboard : leaderboard;
  const maxPoints = Math.max(1, ...rows.map((row) => Number(row.points) || 0));

  return (
    <div className="card mt-4 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-india-blue/[0.08] text-india-blue ring-1 ring-inset ring-india-blue/15">
            <Trophy className="h-4 w-4" aria-hidden="true" />
          </span>
          <div>
            <h3 className="font-display text-xl font-extrabold uppercase leading-none tracking-wide text-india-navy">
              Prediction leaderboard
            </h3>
            <p className="mt-1.5 text-xs text-slate-500">Fan points · updates live</p>
          </div>
        </div>
        <span className="shrink-0 rounded-lg border border-india-line bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-500">
          Points
        </span>
      </div>

      {error && !Array.isArray(liveLeaderboard) ? (
        <p className="mt-3 text-sm text-amber-700" role="alert">
          {error}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-slate-500">
          No scored predictions yet. Points appear after the first predicted over is bowled.
        </p>
      ) : (
        <ol className="mt-4 space-y-3.5" aria-label="Prediction leaderboard">
          {rows.map((row) => {
            const points = Number(row.points) || 0;
            const width = Math.max(6, Math.round((points / maxPoints) * 100));
            return (
              <li key={row.user_id}>
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2 text-slate-800">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-india-blue/10 font-mono text-[10px] font-bold text-india-blue">
                      {row.rank}
                    </span>
                    <span className="truncate font-medium">{row.name}</span>
                  </span>
                  <span className="shrink-0 text-slate-500">
                    <span className="font-bold text-slate-900">{row.points}</span> pts
                    <span className="ml-2 text-xs text-slate-400">
                      {row.correct_predictions}/{row.prediction_count} exact
                    </span>
                  </span>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-india-deep to-india-blue-bright"
                    style={{ width: `${width}%` }}
                  />
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
