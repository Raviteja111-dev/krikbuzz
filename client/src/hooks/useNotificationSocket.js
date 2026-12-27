import { useEffect, useRef } from 'react';

export function buildNotificationSocketUrl(token) {
  if (!token || typeof window === 'undefined') return null;

  const base = import.meta.env.VITE_API_BASE_URL;
  const backend = base ? new URL(base) : window.location;

  const protocol = backend.protocol === 'https:' ? 'wss:' : 'ws:';

  return `${protocol}//${backend.host}/ws/notifications?token=${encodeURIComponent(token)}`;
}
export function useNotificationSocket({
  token,
  onNotification,
  enabled = true,
  createSocket,
  reconnectBaseMs = 1500,
  reconnectMaxMs = 20000,
} = {}) {
  const onNotificationRef = useRef(onNotification);
  onNotificationRef.current = onNotification;

  useEffect(() => {
    if (!token || !enabled) return undefined;
    const canCreate = typeof createSocket === 'function';
    if (!canCreate) {
      if (import.meta.env?.MODE === 'test') return undefined;
      if (typeof WebSocket !== 'function') return undefined;
    }
    const url = buildNotificationSocketUrl(token);
    if (!url) return undefined;

    let stopped = false;
    let socket = null;
    let reconnectTimer = null;
    let attempt = 0;

    const scheduleReconnect = () => {
      if (stopped || reconnectTimer) return;
      const delay = Math.min(reconnectMaxMs, reconnectBaseMs * 2 ** attempt);
      attempt += 1;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        connect();
      }, delay);
    };

    const handleMessage = (messageEvent) => {
      if (stopped) return;
      const raw = typeof messageEvent?.data === 'string' ? messageEvent.data : null;
      if (!raw) return;
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        return;
      }
      if (payload?.type === 'notification' && payload.notification) {
        onNotificationRef.current?.(payload.notification);
      }
    };

    const connect = () => {
      if (stopped) return;
      let nextSocket;
      try {
        nextSocket = createSocket ? createSocket(url) : new WebSocket(url);
      } catch {
        scheduleReconnect();
        return;
      }
      socket = nextSocket;
      const onOpen = () => {
        if (socket !== nextSocket) return;
        attempt = 0;
      };
      const onMessage = (event) => {
        if (socket === nextSocket) handleMessage(event);
      };
      const onClose = () => {
        if (socket !== nextSocket) return;
        socket = null;
        scheduleReconnect();
      };
      const onError = () => {
        try {
          nextSocket.close();
        } catch {
          // Ignore close failures; onClose schedules reconnection.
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
  }, [token, enabled, createSocket, reconnectBaseMs, reconnectMaxMs]);
}
