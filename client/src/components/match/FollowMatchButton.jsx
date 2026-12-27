import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, BellOff } from 'lucide-react';
import { useOptionalAuth } from '../../context/AuthContext.jsx';
import { getFollowState, toggleFollow } from '../../services/api.js';

export default function FollowMatchButton({ source = 'simulated', matchId }) {
  const auth = useOptionalAuth();
  const token = auth?.token ?? null;
  const [following, setFollowing] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!token || !matchId) {
      setFollowing(false);
      setReady(false);
      return undefined;
    }
    let cancelled = false;
    const controller = new AbortController();
    getFollowState(matchId, token, source, controller.signal)
      .then((result) => {
        if (cancelled) return;
        setFollowing(Boolean(result?.following));
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [token, matchId, source]);

  async function handleToggle() {
    if (!token || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await toggleFollow(matchId, source, token);
      setFollowing(Boolean(result?.following));
    } catch (toggleError) {
      setError(toggleError?.message || 'Unable to update match alerts.');
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <Link to="/login" className="btn-secondary px-3 py-1.5 text-xs">
        <Bell className="h-3.5 w-3.5" aria-hidden="true" />
        Log in to follow
      </Link>
    );
  }

  return (
    <div className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={handleToggle}
        disabled={busy || !ready}
        aria-pressed={following}
        className={`px-3 py-1.5 text-xs ${following ? 'btn-primary' : 'btn-secondary'}`}
      >
        {following ? (
          <BellOff className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Bell className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {busy ? 'Updating...' : following ? 'Following' : 'Follow match'}
      </button>
      {error ? (
        <span className="text-[11px] text-rose-600" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}
