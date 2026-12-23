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

  return (
    <div className="card mt-4 p-5 sm:p-6">
      <div className="flex items-center gap-2">
        <Trophy className="h-4 w-4 text-amber-300" aria-hidden="true" />
        <h3 className="text-base font-semibold text-white">Prediction leaderboard</h3>
      </div>

      {error && !Array.isArray(liveLeaderboard) ? (
        <p className="mt-3 text-sm text-amber-200" role="alert">
          {error}
        </p>
      ) : null}

      {rows.length === 0 ? (
        <p className="mt-3 text-sm text-slate-400">
          No scored predictions yet. Points appear after the first predicted over is bowled.
        </p>
      ) : (
        <ol className="mt-3 divide-y divide-white/5" aria-label="Prediction leaderboard">
          {rows.map((row) => (
            <li
              key={row.user_id}
              className="flex items-center justify-between gap-3 py-2 text-sm"
            >
              <span className="flex items-center gap-2 text-slate-200">
                <span className="w-5 text-right font-mono text-xs text-slate-500">
                  {row.rank}
                </span>
                {row.name}
              </span>
              <span className="text-slate-300">
                <span className="font-semibold text-white">{row.points}</span> pts
                <span className="ml-2 text-xs text-slate-500">
                  {row.correct_predictions}/{row.prediction_count} exact
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
