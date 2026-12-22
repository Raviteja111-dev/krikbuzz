import { useCallback, useEffect, useRef, useState } from 'react';
import { getHealth } from '../services/api.js';

const POLL_INTERVAL_MS = 30_000;

export function useApiHealth() {
  const [state, setState] = useState({ status: 'loading', checkedAt: null, message: null });
  const controllerRef = useRef(null);

  const check = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    setState((previous) => ({ ...previous, status: 'loading', message: null }));

    try {
      const data = await getHealth(controller.signal);
      if (controller.signal.aborted) return;

      if (data?.status === 'ok') {
        setState({ status: 'online', checkedAt: new Date(), message: null });
      } else {
        setState({
          status: 'offline',
          checkedAt: new Date(),
          message: 'The server returned an unexpected health response.',
        });
      }
    } catch (error) {
      if (error?.name === 'AbortError') return;
      setState({
        status: 'offline',
        checkedAt: new Date(),
        message: error?.message || 'Unable to reach the Krikbuzz server.',
      });
    }
  }, []);

  useEffect(() => {
    check();
    const intervalId = window.setInterval(check, POLL_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
      controllerRef.current?.abort();
    };
  }, [check]);

  return { ...state, retry: check };
}
