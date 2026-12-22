import { WebSocket, WebSocketServer } from 'ws';
import { MatchHub } from './hub.js';
import { logger as defaultLogger } from '../utils/logger.js';

const MATCH_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_PAYLOAD_BYTES = 16 * 1024;
const HEARTBEAT_INTERVAL_MS = 30_000;
const STATUS_TEXT = {
  400: 'Bad Request',
  404: 'Not Found',
  503: 'Service Unavailable',
};

export function parseSocketQuery(requestUrl = '') {
  let url;
  try {
    url = new URL(requestUrl, 'http://localhost');
  } catch {
    return { ok: false, status: 400, error: 'Invalid request URL' };
  }

  if (url.pathname !== '/ws') {
    return { ok: false, status: 404, error: 'Not found' };
  }

  const matchId = url.searchParams.get('matchId');
  if (!matchId || !MATCH_ID_PATTERN.test(matchId)) {
    return { ok: false, status: 400, error: 'matchId query parameter is required' };
  }

  const sinceRaw = url.searchParams.get('since');
  let since = 0;
  if (sinceRaw !== null && sinceRaw !== '') {
    if (!/^\d+$/.test(sinceRaw)) {
      return { ok: false, status: 400, error: 'since must be a non-negative integer' };
    }
    since = Number(sinceRaw);
    if (!Number.isSafeInteger(since)) {
      return { ok: false, status: 400, error: 'since is out of range' };
    }
  }

  return { ok: true, matchId, since };
}

function rejectUpgrade(socket, statusCode, message) {
  const payload = JSON.stringify({ error: message });
  const response = [
    `HTTP/1.1 ${statusCode} ${STATUS_TEXT[statusCode] ?? 'Error'}`,
    'Connection: close',
    'Content-Type: application/json',
    `Content-Length: ${Buffer.byteLength(payload)}`,
    '',
    payload,
  ].join('\r\n');

  if (socket.writable) socket.end(response);
  else socket.destroy();
}

function safeSend(ws, payload) {
  if (ws.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(payload));
  return true;
}

export function attachWebSocketServer(
  httpServer,
  { logger = defaultLogger, heartbeatIntervalMs = HEARTBEAT_INTERVAL_MS } = {},
) {
  const hub = new MatchHub();
  const wss = new WebSocketServer({
    noServer: true,
    clientTracking: false,
    perMessageDeflate: false,
    maxPayload: MAX_PAYLOAD_BYTES,
  });

  const onUpgrade = (req, socket, head) => {
    const parsed = parseSocketQuery(req.url);

    if (!parsed.ok) {
      rejectUpgrade(socket, parsed.status, parsed.error);
      return;
    }

    try {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req, parsed);
      });
    } catch (error) {
      logger.error('WebSocket upgrade failed', { error });
      socket.destroy();
    }
  };

  httpServer.on('upgrade', onUpgrade);

  wss.on('connection', (ws, req, info = parseSocketQuery(req.url)) => {
    if (!info.ok) {
      ws.close(1008, 'Invalid connection parameters');
      return;
    }

    const client = {
      ws,
      matchId: info.matchId,
      since: info.since,
      isAlive: true,
      connectedAt: Date.now(),
    };

    const connections = hub.add(info.matchId, client);
    logger.info('WebSocket connected', {
      matchId: info.matchId,
      since: info.since,
      connections,
    });

    ws.on('pong', () => {
      client.isAlive = true;
    });

    ws.on('message', (data, isBinary) => {
      if (isBinary || data.length > MAX_PAYLOAD_BYTES) {
        ws.close(1009, 'Message too large');
        return;
      }

      let message;
      try {
        message = JSON.parse(data.toString('utf8'));
      } catch {
        return;
      }

      if (message?.type === 'ping') {
        safeSend(ws, { type: 'pong' });
      }
    });

    ws.on('close', () => {
      const remaining = hub.remove(info.matchId, client);
      logger.info('WebSocket disconnected', { matchId: info.matchId, remaining });
    });

    ws.on('error', (error) => {
      logger.warn('WebSocket error', { matchId: info.matchId, message: error.message });
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of hub.clients()) {
      if (!client.isAlive) {
        client.ws.terminate();
        continue;
      }
      client.isAlive = false;
      try {
        client.ws.ping();
      } catch (error) {
        logger.warn('WebSocket ping failed', { matchId: client.matchId, message: error.message });
      }
    }
  }, heartbeatIntervalMs);
  heartbeat.unref?.();

  const close = () =>
    new Promise((resolve) => {
      clearInterval(heartbeat);
      httpServer.off('upgrade', onUpgrade);

      for (const client of hub.clients()) {
        try {
          client.ws.close(1001, 'Server shutting down');
        } catch {
          client.ws.terminate();
        }
      }

      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };

      const forceTimer = setTimeout(() => {
        for (const client of hub.clients()) client.ws.terminate();
        finish();
      }, 1000);
      forceTimer.unref?.();

      wss.close(() => {
        clearTimeout(forceTimer);
        finish();
      });
    });

  return { wss, hub, close };
}
