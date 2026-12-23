import http from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { attachWebSocketServer } from '../../server/src/websocket/index.js';
import { createLogger } from '../../server/src/utils/logger.js';

const silentLogger = createLogger({ silent: true });

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server.address().port));
  });
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.once('open', () => resolve(ws));
    ws.once('error', reject);
    ws.once('unexpected-response', (req, res) => {
      reject(new Error(`Unexpected upgrade response: ${res.statusCode}`));
    });
  });
}

function connectRejection(url) {
  return new Promise((resolve) => {
    const ws = new WebSocket(url);
    ws.once('unexpected-response', (req, res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        ws.terminate();
        resolve({ status: res.statusCode, body });
      });
    });
    ws.once('error', () => {});
  });
}

function collectMessages(ws, count, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    const messages = [];
    const timer = setTimeout(() => {
      ws.off('message', onMessage);
      reject(new Error(`Timed out after ${messages.length}/${count} messages`));
    }, timeoutMs);
    const onMessage = (data) => {
      messages.push(JSON.parse(data.toString('utf8')));
      if (messages.length === count) {
        clearTimeout(timer);
        ws.off('message', onMessage);
        resolve(messages);
      }
    };
    ws.on('message', onMessage);
  });
}

function makeRow(seq) {
  return {
    seq,
    match_id: 'demo',
    game_no: 1,
    innings: 1,
    over_number: Math.floor((seq - 1) / 6) + 1,
    ball_number: ((seq - 1) % 6) + 1,
    batter: 'Rohan Mehta',
    bowler: 'Sanjay Iyer',
    batter_runs: seq % 7 === 0 ? 0 : 1,
    extra_type: null,
    extra_runs: 0,
    total_runs: seq % 7 === 0 ? 0 : 1,
    is_wicket: seq % 7 === 0,
    wicket_type: seq % 7 === 0 ? 'bowled' : null,
    is_legal: true,
    commentary: `Ball ${seq} commentary`,
    commentary_source: 'template',
    created_at: new Date(Date.UTC(2026, 11, 22, 13, 0, seq)).toISOString(),
  };
}

function makeBallEvent(seq) {
  return {
    type: 'ball',
    seq,
    matchId: 'demo',
    game_no: 1,
    innings: 1,
    over: Math.floor((seq - 1) / 6) + 1,
    ball: ((seq - 1) % 6) + 1,
    batter: 'Rohan Mehta',
    bowler: 'Sanjay Iyer',
    runs: 1,
    batter_runs: 1,
    extras: 0,
    total_runs: 1,
    wicket: false,
    wicket_type: null,
    commentary: `Live ball ${seq}`,
    created_at: new Date().toISOString(),
  };
}

function createFakeRepository(rows, { delayMs = 0 } = {}) {
  return {
    async findMatch(matchId) {
      return matchId === 'demo' ? { id: 'demo' } : null;
    },
    async listRawBallsSince(matchId, since, { limit = 500 } = {}) {
      if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
      if (matchId !== 'demo') return null;
      return rows.filter((row) => row.seq > since).slice(0, limit);
    },
  };
}

async function startServer({ rows = [], delayMs = 0, replayBatchSize = 500 } = {}) {
  const server = http.createServer((req, res) => {
    res.statusCode = 404;
    res.end();
  });
  const wsHandle = attachWebSocketServer(server, {
    logger: silentLogger,
    heartbeatIntervalMs: 60_000,
    matchesRepository: createFakeRepository(rows, { delayMs }),
    replayBatchSize,
  });
  const port = await listen(server);
  const url = (matchId, since = 0) =>
    `ws://127.0.0.1:${port}/ws?matchId=${matchId}&since=${since}`;
  return { server, wsHandle, port, url };
}

describe('WebSocket replay and live handoff', () => {
  const cleanups = [];

  afterEach(async () => {
    for (const cleanup of cleanups.splice(0).reverse()) {
      await cleanup();
    }
  });

  it('rejects an upgrade for a match that does not exist with JSON 404', async () => {
    const { server, wsHandle, url } = await startServer();
    cleanups.push(async () => {
      await wsHandle.close();
      await new Promise((resolve) => server.close(resolve));
    });

    const result = await connectRejection(url('missing', 0));
    expect(result.status).toBe(404);
    expect(JSON.parse(result.body)).toEqual({ error: 'Match not found' });
  });

  it('replays missed balls in ascending batches, buffers live events, and skips duplicates', async () => {
    const rows = Array.from({ length: 12 }, (_, index) => makeRow(index + 1));
    const { server, wsHandle, url } = await startServer({
      rows,
      delayMs: 25,
      replayBatchSize: 5,
    });
    cleanups.push(async () => {
      await wsHandle.close();
      await new Promise((resolve) => server.close(resolve));
    });

    const ws = await connect(url('demo', 3));
    const messages = collectMessages(ws, 10);

    wsHandle.hub.broadcast('demo', makeBallEvent(8));
    wsHandle.hub.broadcast('demo', makeBallEvent(13));

    const received = await messages;
    expect(received.map((message) => message.seq)).toEqual([4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(received.every((message) => message.type === 'ball')).toBe(true);
    expect(received.at(-1).commentary).toBe('Live ball 13');
    ws.close();
  });

  it('delivers every live ball to 50 clients in under one second locally', async () => {
    const rows = Array.from({ length: 15 }, (_, index) => makeRow(index + 1));
    const { server, wsHandle, url } = await startServer({ rows });
    cleanups.push(async () => {
      await wsHandle.close();
      await new Promise((resolve) => server.close(resolve));
    });

    const sockets = await Promise.all(
      Array.from({ length: 50 }, () => connect(url('demo', 0))),
    );
    try {
      await vi.waitFor(
        () => {
          let ready = 0;
          for (const client of wsHandle.hub.clients()) {
            if (!client.replaying) ready += 1;
          }
          expect(ready).toBe(50);
        },
        { timeout: 5000 },
      );

      const deliveries = sockets.map((ws) =>
        new Promise((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('Timed out waiting for live ball')), 3000);
          ws.once('message', (data) => {
            clearTimeout(timer);
            resolve({
              receivedAt: performance.now(),
              message: JSON.parse(data.toString('utf8')),
            });
          });
        }),
      );

      const startedAt = performance.now();
      wsHandle.hub.broadcast('demo', makeBallEvent(16));
      const results = await Promise.all(deliveries);
      const elapsedMs = performance.now() - startedAt;
      const latencies = results.map((result) => result.receivedAt - startedAt);

      expect(results.every((result) => result.message.seq === 16)).toBe(true);
      expect(Math.max(...latencies)).toBeLessThan(1000);
      expect(elapsedMs).toBeLessThan(1000);
    } finally {
      for (const ws of sockets) ws.close();
    }
  });
});
