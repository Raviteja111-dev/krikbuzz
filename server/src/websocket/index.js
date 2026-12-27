import { WebSocket, WebSocketServer } from 'ws';
import { MatchHub } from './hub.js';
import { toBallEvent } from '../services/scoring/commitDelivery.js';
import { logger as defaultLogger } from '../utils/logger.js';

const MATCH_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_PAYLOAD_BYTES = 16 * 1024;
const HEARTBEAT_INTERVAL_MS = 30_000;
const DEFAULT_MAX_CONNECTIONS = 500;
const REPLAY_BATCH_SIZE = 500;
const STATUS_TEXT = {
  400: 'Bad Request',
  404: 'Not Found',
  503: 'Service Unavailable',
};

export function parseNotificationSocketQuery(requestUrl = '') {
  let url;
  try {
    url = new URL(requestUrl, 'http://localhost');
  } catch {
    return { ok: false, status: 400, error: 'Invalid request URL' };
  }
  if (url.pathname !== '/ws/notifications') {
    return { ok: false, status: 404, error: 'Not found' };
  }
  const token = url.searchParams.get('token');
  if (!token || token.trim() === '' || token.length > 4096) {
    return { ok: false, status: 400, error: 'token query parameter is required' };
  }
  return { ok: true, notification: true, token: token.trim() };
}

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

function rowToBallEvent(row) {
  if (row && row.over_number !== undefined) return toBallEvent(row);
  return {
    type: 'ball',
    seq: row.seq,
    matchId: row.match_id,
    game_no: row.game_no,
    innings: row.innings,
    over: row.over,
    ball: row.ball,
    batter: row.batter,
    bowler: row.bowler,
    runs: row.total_runs ?? row.runs,
    batter_runs: row.batter_runs,
    extras: row.extra_runs,
    total_runs: row.total_runs ?? row.runs,
    wicket: row.is_wicket,
    wicket_type: row.wicket_type,
    commentary: row.commentary,
    created_at: row.created_at,
  };
}

function compareBufferedEvents(left, right) {
  const leftSeq = typeof left?.seq === 'number' ? left.seq : Number.MAX_SAFE_INTEGER;
  const rightSeq = typeof right?.seq === 'number' ? right.seq : Number.MAX_SAFE_INTEGER;
  return leftSeq - rightSeq;
}

export function attachWebSocketServer(
  httpServer,
  {
    logger = defaultLogger,
    heartbeatIntervalMs = HEARTBEAT_INTERVAL_MS,
    hub = new MatchHub(),
    matchesRepository = null,
    externalMatchesRepository = null,
    authService = null,
    replayBatchSize = REPLAY_BATCH_SIZE,
    maxConnections = DEFAULT_MAX_CONNECTIONS,
  } = {},
) {
  const wss = new WebSocketServer({
    noServer: true,
    clientTracking: false,
    perMessageDeflate: false,
    maxPayload: MAX_PAYLOAD_BYTES,
  });

  const connectionLimit =
    Number.isInteger(maxConnections) && maxConnections > 0
      ? maxConnections
      : DEFAULT_MAX_CONNECTIONS;

  const onUpgrade = (req, socket, head) => {
    const proceed = (parsed) => {
      if (socket.destroyed) return;
      try {
        wss.handleUpgrade(req, socket, head, (ws) => {
          wss.emit('connection', ws, req, parsed);
        });
      } catch (error) {
        logger.error('WebSocket upgrade failed', { error });
        socket.destroy();
      }
    };

    let requestPath = '';
    try {
      requestPath = new URL(req.url, 'http://localhost').pathname;
    } catch {
      requestPath = '';
    }

    if (requestPath === '/ws/notifications') {
      const notificationQuery = parseNotificationSocketQuery(req.url);
      if (!notificationQuery.ok) {
        rejectUpgrade(socket, notificationQuery.status, notificationQuery.error);
        return;
      }
      if (hub.totalClients() >= connectionLimit) {
        rejectUpgrade(socket, 503, 'Too many WebSocket connections');
        return;
      }
      if (!authService || typeof authService.getUserFromToken !== 'function') {
        rejectUpgrade(socket, 503, 'Authentication service unavailable');
        return;
      }
      Promise.resolve()
        .then(() => authService.getUserFromToken(notificationQuery.token))
        .then((user) => {
          if (!user?.id) {
            rejectUpgrade(socket, 401, 'Invalid or expired token.');
            return;
          }
          proceed({ ok: true, notification: true, userId: user.id });
        })
        .catch((error) => {
          const status = Number.isInteger(error?.status) ? error.status : 401;
          if (status >= 500) {
            rejectUpgrade(socket, 503, 'Authentication service unavailable');
          } else {
            rejectUpgrade(socket, 401, 'Invalid or expired token.');
          }
        });
      return;
    }

    const parsed = parseSocketQuery(req.url);

    if (!parsed.ok) {
      rejectUpgrade(socket, parsed.status, parsed.error);
      return;
    }

    if (hub.totalClients() >= connectionLimit) {
      rejectUpgrade(socket, 503, 'Too many WebSocket connections');
      return;
    }

    const canResolveSimulated =
      matchesRepository && typeof matchesRepository.findMatch === 'function';
    const canResolveExternal =
      externalMatchesRepository && typeof externalMatchesRepository.findById === 'function';
    if (canResolveSimulated || canResolveExternal) {
      Promise.resolve()
        .then(async () => {
          if (canResolveSimulated) {
            const match = await matchesRepository.findMatch(parsed.matchId);
            if (match) return match;
          }
          if (canResolveExternal) {
            return externalMatchesRepository.findById(parsed.matchId);
          }
          return null;
        })
        .then((match) => {
          if (!match) {
            rejectUpgrade(socket, 404, 'Match not found');
            return;
          }
          proceed(parsed);
        })
        .catch((error) => {
          logger.error('WebSocket match validation failed', { error });
          rejectUpgrade(socket, 503, 'Match service unavailable');
        });
      return;
    }

    proceed(parsed);
  };

  httpServer.on('upgrade', onUpgrade);

  async function fetchReplayBatch(matchId, cursor) {
    if (!matchesRepository) return [];
    if (typeof matchesRepository.listRawBallsSince === 'function') {
      const rows = await matchesRepository.listRawBallsSince(matchId, cursor, {
        limit: replayBatchSize,
      });
      return rows ?? [];
    }
    if (typeof matchesRepository.listBallsSince === 'function') {
      const rows = await matchesRepository.listBallsSince(matchId, cursor, {
        limit: replayBatchSize,
      });
      return rows ?? [];
    }
    return [];
  }

  async function runReplay(client) {
    try {
      let cursor = client.lastSentSeq;
      while (client.ws.readyState === WebSocket.OPEN) {
        const rows = await fetchReplayBatch(client.matchId, cursor);
        if (rows.length === 0) break;

        for (const row of rows) {
          if (client.ws.readyState !== WebSocket.OPEN) return;
          const event = rowToBallEvent(row);
          if (event.seq <= client.lastSentSeq) continue;
          if (!safeSend(client.ws, event)) return;
          client.lastSentSeq = event.seq;
          cursor = event.seq;
        }

        if (rows.length < replayBatchSize) break;
      }

      if (client.ws.readyState !== WebSocket.OPEN) return;

      const buffered = Array.isArray(client.buffer) ? client.buffer.splice(0) : [];
      buffered.sort(compareBufferedEvents);
      for (const payload of buffered) {
        if (client.ws.readyState !== WebSocket.OPEN) return;
        if (payload?.type === 'ball' && payload.seq <= client.lastSentSeq) continue;
        if (!safeSend(client.ws, payload)) return;
        if (payload?.type === 'ball') client.lastSentSeq = payload.seq;
      }

      client.replaying = false;
    } catch (error) {
      logger.error('WebSocket replay failed', {
        matchId: client.matchId,
        since: client.since,
        message: error?.message,
      });
      client.replaying = false;
      try {
        client.ws.close(1011, 'Replay failed');
      } catch {
        client.ws.terminate();
      }
    }
  }

  wss.on('connection', (ws, req, info = parseSocketQuery(req.url)) => {
    if (!info.ok) {
      ws.close(1008, 'Invalid connection parameters');
      return;
    }
    if (hub.totalClients() >= connectionLimit) {
      ws.close(1013, 'Too many WebSocket connections');
      return;
    }

    const client = {
      ws,
      matchId: info.notification ? null : info.matchId,
      userId: info.notification ? info.userId : null,
      since: info.notification ? 0 : info.since,
      isAlive: true,
      connectedAt: Date.now(),
      replaying: info.notification ? false : Boolean(matchesRepository),
      buffer: [],
      lastSentSeq: info.notification ? 0 : info.since,
    };

    if (info.notification) {
      const connections = hub.addUser(info.userId, client);
      logger.info('Notification WebSocket connected', { userId: info.userId, connections });
      safeSend(ws, { type: 'notification_ready' });
    } else {
      const connections = hub.add(info.matchId, client);
      logger.info('WebSocket connected', {
        matchId: info.matchId,
        since: info.since,
        connections,
      });
      if (client.replaying) void runReplay(client);
    }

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
        safeSend(ws, { type: 'error', error: 'Invalid JSON message' });
        return;
      }

      if (message?.type === 'ping') {
        safeSend(ws, { type: 'pong' });
      }
    });

    ws.on('close', () => {
      if (info.notification) {
        const remaining = hub.removeUser(info.userId, client);
        logger.info('Notification WebSocket disconnected', {
          userId: info.userId,
          remaining,
        });
        return;
      }
      const remaining = hub.remove(info.matchId, client);
      logger.info('WebSocket disconnected', { matchId: info.matchId, remaining });
    });

    ws.on('error', (error) => {
      logger.warn('WebSocket error', {
        matchId: info.matchId ?? null,
        userId: info.userId ?? null,
        message: error.message,
      });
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
