import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { createApp } from '../../server/src/app.js';
import { parseEnv } from '../../server/src/config/env.js';
import { createLogger } from '../../server/src/utils/logger.js';
import { attachWebSocketServer, parseSocketQuery } from '../../server/src/websocket/index.js';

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

function connectExpectRejection(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error('Timed out waiting for upgrade rejection'));
    }, 3000);

    ws.once('open', () => {
      clearTimeout(timer);
      ws.terminate();
      resolve({ status: 101, body: '' });
    });

    ws.once('unexpected-response', (req, res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => {
        clearTimeout(timer);
        ws.terminate();
        resolve({ status: res.statusCode, body });
      });
    });

    ws.once('error', () => {});
  });
}

function nextMessage(ws, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      ws.off('message', onMessage);
      reject(new Error('Timed out waiting for WebSocket message'));
    }, timeoutMs);

    const onMessage = (data) => {
      clearTimeout(timer);
      resolve(JSON.parse(data.toString('utf8')));
    };

    ws.once('message', onMessage);
  });
}

describe('parseSocketQuery', () => {
  it('parses a valid /ws request with since', () => {
    expect(parseSocketQuery('/ws?matchId=demo&since=42')).toEqual({
      ok: true,
      matchId: 'demo',
      since: 42,
    });
  });

  it('defaults since to 0 when omitted or empty', () => {
    expect(parseSocketQuery('/ws?matchId=demo')).toEqual({ ok: true, matchId: 'demo', since: 0 });
    expect(parseSocketQuery('/ws?matchId=demo&since=')).toEqual({
      ok: true,
      matchId: 'demo',
      since: 0,
    });
  });

  it('rejects missing or invalid matchId', () => {
    expect(parseSocketQuery('/ws?since=0')).toMatchObject({ ok: false, status: 400 });
    expect(parseSocketQuery('/ws?matchId=bad%20id')).toMatchObject({ ok: false, status: 400 });
    expect(parseSocketQuery('/ws?matchId=')).toMatchObject({ ok: false, status: 400 });
  });

  it('rejects invalid since values', () => {
    expect(parseSocketQuery('/ws?matchId=demo&since=-1')).toMatchObject({ ok: false, status: 400 });
    expect(parseSocketQuery('/ws?matchId=demo&since=1.5')).toMatchObject({ ok: false, status: 400 });
    expect(parseSocketQuery('/ws?matchId=demo&since=abc')).toMatchObject({ ok: false, status: 400 });
    expect(parseSocketQuery('/ws?matchId=demo&since=99999999999999999999')).toMatchObject({
      ok: false,
      status: 400,
    });
  });

  it('rejects paths other than /ws', () => {
    expect(parseSocketQuery('/socket?matchId=demo&since=0')).toMatchObject({ ok: false, status: 404 });
    expect(parseSocketQuery('/ws/extra?matchId=demo')).toMatchObject({ ok: false, status: 404 });
  });
});

describe('WebSocket foundation', () => {
  let server;
  let wsHandle;
  let port;

  beforeAll(async () => {
    const app = createApp({
      config: parseEnv({ NODE_ENV: 'test' }),
      logger: silentLogger,
      staticDir: '/nonexistent-krikbuzz-static-dir-for-ws-test',
    });
    server = http.createServer(app);
    wsHandle = attachWebSocketServer(server, {
      logger: silentLogger,
      heartbeatIntervalMs: 60_000,
    });
    port = await listen(server);
  });

  afterAll(async () => {
    await wsHandle.close();
    await new Promise((resolve) => server.close(resolve));
  });

  const wsUrl = (matchId, since = 0) =>
    `ws://127.0.0.1:${port}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`;

  it('accepts a public connection for a valid matchId and since', async () => {
    const ws = await connect(wsUrl('demo', 0));
    try {
      expect(ws.readyState).toBe(WebSocket.OPEN);
      expect(wsHandle.hub.count('demo')).toBe(1);
    } finally {
      ws.close();
    }
    await vi.waitFor(() => expect(wsHandle.hub.count('demo')).toBe(0));
  });

  it('answers ping with pong', async () => {
    const ws = await connect(wsUrl('demo', 0));
    try {
      const pong = nextMessage(ws);
      ws.send(JSON.stringify({ type: 'ping' }));
      await expect(pong).resolves.toEqual({ type: 'pong' });
    } finally {
      ws.close();
    }
  });

  it('rejects an upgrade without matchId and returns JSON 400', async () => {
    const result = await connectExpectRejection(`ws://127.0.0.1:${port}/ws?since=0`);

    expect(result.status).toBe(400);
    expect(JSON.parse(result.body)).toEqual({ error: 'matchId query parameter is required' });
  });

  it('rejects an upgrade with an invalid since value', async () => {
    const result = await connectExpectRejection(`ws://127.0.0.1:${port}/ws?matchId=demo&since=-5`);

    expect(result.status).toBe(400);
    expect(JSON.parse(result.body)).toEqual({ error: 'since must be a non-negative integer' });
  });

  it('rejects an upgrade on an unknown path and never serves SPA HTML', async () => {
    const result = await connectExpectRejection(`ws://127.0.0.1:${port}/not-ws?matchId=demo`);

    expect(result.status).toBe(404);
    expect(JSON.parse(result.body)).toEqual({ error: 'Not found' });
  });

  it('broadcasts a JSON payload only to clients watching the matching match', async () => {
    const demoA = await connect(wsUrl('demo', 0));
    const demoB = await connect(wsUrl('demo', 0));
    const other = await connect(wsUrl('other', 0));

    try {
      expect(wsHandle.hub.count('demo')).toBe(2);
      expect(wsHandle.hub.count('other')).toBe(1);

      const messageA = nextMessage(demoA);
      const messageB = nextMessage(demoB);
      const sent = wsHandle.hub.broadcast('demo', { type: 'test', seq: 1 });

      expect(sent).toBe(2);
      await expect(messageA).resolves.toEqual({ type: 'test', seq: 1 });
      await expect(messageB).resolves.toEqual({ type: 'test', seq: 1 });
      expect(wsHandle.hub.broadcast('nobody', { type: 'test', seq: 2 })).toBe(0);
    } finally {
      demoA.close();
      demoB.close();
      other.close();
    }

    await vi.waitFor(() => {
      expect(wsHandle.hub.count('demo')).toBe(0);
      expect(wsHandle.hub.count('other')).toBe(0);
    });
  });
});

describe('WebSocket external match subscriptions', () => {
  let server;
  let wsHandle;
  let port;
  const externalId = '11111111-1111-4111-8111-111111111111';

  beforeAll(async () => {
    const app = createApp({
      config: parseEnv({ NODE_ENV: 'test' }),
      logger: silentLogger,
      staticDir: '/nonexistent-krikbuzz-static-dir-for-external-ws-test',
    });
    server = http.createServer(app);
    wsHandle = attachWebSocketServer(server, {
      logger: silentLogger,
      heartbeatIntervalMs: 60_000,
      matchesRepository: {
        findMatch: async () => null,
        listRawBallsSince: async () => [],
      },
      externalMatchesRepository: {
        findById: async (id) => (id === externalId ? { id, data_source: 'external' } : null),
      },
    });
    port = await listen(server);
  });

  afterAll(async () => {
    await wsHandle.close();
    await new Promise((resolve) => server.close(resolve));
  });

  it('accepts an external internal id and broadcasts external_match without seq', async () => {
    const ws = await connect(
      `ws://127.0.0.1:${port}/ws?matchId=${externalId}&since=0`,
    );
    try {
      expect(ws.readyState).toBe(WebSocket.OPEN);
      await vi.waitFor(() => expect(wsHandle.hub.count(externalId)).toBe(1));

      const message = nextMessage(ws);
      const event = {
        type: 'external_match',
        data_source: 'external',
        provider_match_id: 'provider-1',
        matchId: externalId,
      };
      expect(wsHandle.hub.broadcast(externalId, event)).toBe(1);
      await expect(message).resolves.toEqual(event);
      const received = await message;
      expect(received).not.toHaveProperty('seq');
    } finally {
      ws.close();
    }

    await vi.waitFor(() => expect(wsHandle.hub.count(externalId)).toBe(0));
  });

  it('still rejects ids that are absent from both match repositories', async () => {
    const result = await connectExpectRejection(
      `ws://127.0.0.1:${port}/ws?matchId=unknown-match&since=0`,
    );
    expect(result.status).toBe(404);
    expect(JSON.parse(result.body)).toEqual({ error: 'Match not found' });
  });
});
