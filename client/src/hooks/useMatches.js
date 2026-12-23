import { useCallback, useEffect, useRef, useState } from 'react';
import { getMatches } from '../services/api.js';
import { readOfflineMatches, writeOfflineMatches } from '../utils/offlineScorecard.js';

export const MATCH_POLL_INTERVAL_MS = 4000;

export function useMatches({ pollIntervalMs = MATCH_POLL_INTERVAL_MS } = {}) {
  const [state, setState] = useState({
    status: 'loading',
    matches: [],
    error: null,
    stale: false,
    offline: false,
    savedAt: null,
  });
  const inFlightRef = useRef(false);
  const requestRef = useRef(0);

  const load = useCallback(async ({ signal, showLoading = false } = {}) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;

    if (showLoading) {
      setState((previous) => ({
        ...previous,
        status: previous.matches.length > 0 ? previous.status : 'loading',
        error: null,
      }));
    }

    try {
      const data = await getMatches(signal);
      if (requestRef.current !== requestId) return;
      const matches = Array.isArray(data?.matches) ? data.matches : [];
      writeOfflineMatches(matches);
      setState({ status: 'ready', matches, error: null, stale: false, offline: false, savedAt: null });
    } catch (error) {
      if (error?.name === 'AbortError' || requestRef.current !== requestId) return;
      setState((previous) => {
        if (previous.matches.length > 0) {
          return {
            ...previous,
            error: error?.message || 'Unable to load matches.',
            stale: true,
            offline: false,
          };
        }
        const offlineSnapshot =
          typeof navigator !== 'undefined' && navigator.onLine === false
            ? readOfflineMatches()
            : null;
        if (offlineSnapshot && offlineSnapshot.matches.length > 0) {
          return {
            status: 'ready',
            matches: offlineSnapshot.matches,
            error: null,
            stale: true,
            offline: true,
            savedAt: offlineSnapshot.savedAt,
          };
        }
        return {
          ...previous,
          status: 'error',
          error: error?.message || 'Unable to load matches.',
          stale: false,
          offline: false,
        };
      });
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load({ signal: controller.signal });

    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      load({ signal: controller.signal });
    }, pollIntervalMs);

    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [load, pollIntervalMs]);

  const retry = useCallback(() => {
    load({ showLoading: true });
  }, [load]);

  const refresh = useCallback(() => load(), [load]);

  return { ...state, retry, refresh };
}
