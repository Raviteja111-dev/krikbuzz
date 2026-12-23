import { useCallback, useEffect, useRef, useState } from 'react';
import {
  getExternalCommentary,
  getExternalMatch,
  getExternalScorecard,
} from '../services/api.js';

export const EXTERNAL_MATCH_POLL_INTERVAL_MS = 30_000;

const initialState = {
  status: 'loading',
  match: null,
  provider: null,
  scorecard: null,
  commentary: null,
  error: null,
};

export function useExternalMatchDetail(
  matchId,
  { pollIntervalMs = EXTERNAL_MATCH_POLL_INTERVAL_MS } = {},
) {
  const [state, setState] = useState(initialState);
  const requestRef = useRef(0);

  const load = useCallback(
    async ({ signal, showLoading = false } = {}) => {
      if (!matchId) return;
      const requestId = requestRef.current + 1;
      requestRef.current = requestId;

      if (showLoading) {
        setState((previous) => ({
          ...previous,
          status: previous.match ? previous.status : 'loading',
          error: null,
        }));
      }

      try {
        const detail = await getExternalMatch(matchId, signal);
        if (requestRef.current !== requestId) return;
        const [scorecardResult, commentaryResult] = await Promise.allSettled([
          getExternalScorecard(matchId, signal),
          getExternalCommentary(matchId, signal),
        ]);
        if (requestRef.current !== requestId) return;

        setState({
          status: 'ready',
          match: detail?.match ?? null,
          provider: detail?.provider ?? null,
          scorecard: scorecardResult.status === 'fulfilled' ? scorecardResult.value : null,
          commentary: commentaryResult.status === 'fulfilled' ? commentaryResult.value : null,
          error: null,
        });
      } catch (error) {
        if (error?.name === 'AbortError' || requestRef.current !== requestId) return;
        if (error?.status === 404) {
          setState({
            status: 'not-found',
            match: null,
            provider: null,
            scorecard: null,
            commentary: null,
            error: null,
          });
          return;
        }
        setState((previous) => ({
          ...previous,
          status: previous.match ? 'ready' : 'error',
          error: error?.message || 'Unable to load this real cricket match.',
        }));
      }
    },
    [matchId],
  );

  useEffect(() => {
    setState(initialState);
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

  const retry = useCallback(() => load({ showLoading: true }), [load]);
  const refresh = useCallback(() => load(), [load]);

  return { ...state, retry, refresh };
}
