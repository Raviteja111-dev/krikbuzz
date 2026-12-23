import { useEffect, useRef, useState } from 'react';
import { getMatchBalls } from '../services/api.js';
import {
  ballRowToEvent,
  buildSocketUrl,
  computeInitialSince,
  getReconnectDelay,
  writeStoredSeq,
} from '../utils/liveEvents.js';

const MAX_BACKFILL_PAGES = 20;

export function useMatchSocket({
  matchId,
  initialSeq = 0,
  onEvent,
  enabled = true,
  createSocket,
  reconnectBaseMs = 1000,
  reconnectMaxMs = 30000,
} = {}) {
  const [connectionState, setConnectionState] = useState('connecting');
  const [lastSeq, setLastSeq] = useState(initialSeq);
  const onEventRef = useRef(onEvent);
  const initialSeqRef = useRef(initialSeq);
  const createSocketRef = useRef(createSocket);
  onEventRef.current = onEvent;
  initialSeqRef.current = initialSeq;
  createSocketRef.current = createSocket;

  useEffect(() => {
    if (!matchId || !enabled) {
      setConnectionState('unavailable');
      return undefined;
    }

    const hasSocket =
      typeof createSocketRef.current === 'function' || typeof WebSocket === 'function';
    if (!hasSocket) {
      setConnectionState('unavailable');
      return undefined;
    }

    const startSeq = computeInitialSince(matchId, initialSeqRef.current);
    let currentSeq = startSeq;
    let stopped = false;
    let socket = null;
    let reconnectTimer = null;
    let attempt = 0;
    let queue = Promise.resolve();
    let backfillPromise = null;

    setLastSeq(currentSeq);

    const persist = (seq) => {
      currentSeq = seq;
      setLastSeq(seq);
      writeStoredSeq(matchId, seq);
    };

    const runBackfill = async () => {
      if (backfillPromise) {
        await backfillPromise;
        return;
      }
      backfillPromise = (async () => {
        let cursor = currentSeq;
        for (let page = 0; page < MAX_BACKFILL_PAGES; page += 1) {
          const data = await getMatchBalls(matchId, cursor);
          const rows = Array.isArray(data?.balls) ? data.balls : [];
          if (rows.length === 0) break;
          for (const row of rows) {
            const event = ballRowToEvent(row);
            if (event.seq <= currentSeq) continue;
            persist(event.seq);
            onEventRef.current?.(event, { backfilled: true });
            cursor = event.seq;
          }
          if (rows.length < 500) break;
        }
      })();
      try {
        await backfillPromise;
      } finally {
        backfillPromise = null;
      }
    };

    const handleEvent = async (event) => {
      if (!event || typeof event !== 'object' || stopped) return;

      if (event.type === 'ball') {
        if (typeof event.seq !== 'number' || event.seq <= currentSeq) return;
        if (event.seq > currentSeq + 1) {
          try {
            await runBackfill();
          } catch {
            // Backfill failures are recovered by the next reconnect replay.
          }
          if (event.seq <= currentSeq) return;
        }
        persist(event.seq);
        onEventRef.current?.(event, { backfilled: false });
        return;
      }

      onEventRef.current?.(event, { backfilled: false });
    };

    const enqueueEvent = (event) => {
      queue = queue.then(() => handleEvent(event)).catch(() => {});
    };

    const scheduleReconnect = () => {
      if (stopped || reconnectTimer) return;
      setConnectionState('reconnecting');
      const delay = getReconnectDelay(attempt, {
        baseMs: reconnectBaseMs,
        maxMs: reconnectMaxMs,
      });
      attempt += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    const connect = () => {
      if (stopped) return;
      setConnectionState(attempt === 0 ? 'connecting' : 'reconnecting');
      const url = buildSocketUrl(matchId, currentSeq);
      let nextSocket;
      try {
        nextSocket = createSocketRef.current
          ? createSocketRef.current(url)
          : new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }
      socket = nextSocket;

      const onOpen = () => {
        if (stopped || socket !== nextSocket) return;
        attempt = 0;
        setConnectionState('live');
      };

      const onMessage = (messageEvent) => {
        if (stopped || socket !== nextSocket) return;
        const raw = typeof messageEvent.data === 'string' ? messageEvent.data : null;
        if (!raw) return;
        let payload;
        try {
          payload = JSON.parse(raw);
        } catch {
          return;
        }
        if (payload?.type === 'pong') return;
        enqueueEvent(payload);
      };

      const onClose = () => {
        if (stopped || socket !== nextSocket) return;
        socket = null;
        scheduleReconnect();
      };

      const onError = () => {
        if (stopped || socket !== nextSocket) return;
        try {
          nextSocket.close();
        } catch {
          // Ignore close errors; onClose schedules the reconnect.
        }
      };

      if (typeof nextSocket.addEventListener === 'function') {
        nextSocket.addEventListener('open', onOpen);
        nextSocket.addEventListener('message', onMessage);
        nextSocket.addEventListener('close', onClose);
        nextSocket.addEventListener('error', onError);
      } else {
        nextSocket.onopen = onOpen;
        nextSocket.onmessage = onMessage;
        nextSocket.onclose = onClose;
        nextSocket.onerror = onError;
      }
    };

    connect();

    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (socket) {
        try {
          socket.onopen = null;
          socket.onmessage = null;
          socket.onclose = null;
          socket.onerror = null;
          socket.close();
        } catch {
          // Ignore cleanup errors.
        }
      }
    };
  }, [matchId, enabled, reconnectBaseMs, reconnectMaxMs]);

  return { connectionState, lastSeq };
}
