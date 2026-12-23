import { useCallback, useEffect, useRef, useState } from 'react';
import { getExternalMatches } from '../services/api.js';

export const EXTERNAL_MATCH_POLL_INTERVAL_MS = 30_000;

function normalizePayload(data) {
  const matches = Array.isArray(data?.matches) ? data.matches : [];
  const provider = data?.provider && typeof data.provider === 'object' ? data.provider : null;
  return {
    matches,
    provider,
    stale: Boolean(data?.stale),
    fetchedAt: data?.fetched_at ?? null,
  };
}

export function useExternalMatches({ pollIntervalMs = EXTERNAL_MATCH_POLL_INTERVAL_MS } = {}) {
  const [state, setState] = useState({
    status: 'loading',
    matches: [],
    provider: null,
    stale: false,
    fetchedAt: null,
    error: null,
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
      const data = await getExternalMatches(signal);
      if (requestRef.current !== requestId) return;
      const normalized = normalizePayload(data);
      setState({
        status: 'ready',
        matches: normalized.matches,
        provider: normalized.provider,
        stale: normalized.stale,
        fetchedAt: normalized.fetchedAt,
        error: null,
      });
    } catch (error) {
      if (error?.name === 'AbortError' || requestRef.current !== requestId) return;
      setState((previous) => ({
        ...previous,
        status: previous.matches.length > 0 ? 'ready' : 'error',
        error: error?.message || 'Unable to load real cricket matches.',
        stale: previous.matches.length > 0 ? true : previous.stale,
      }));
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

  const retry = useCallback(() => load({ showLoading: true }), [load]);
  const refresh = useCallback(() => load(), [load]);

  return { ...state, retry, refresh };
}
