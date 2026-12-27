import http from 'node:http';
import net from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WebSocket } from 'ws';
import { MatchHub } from '../../server/src/websocket/hub.js';
import { attachWebSocketServer } from '../../server/src/websocket/index.js';
import { createRedisEventBridge } from '../../server/src/websocket/redisBridge.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };

function encodeBulk(value) {
  const text = String(value);
  return `$${Buffer.byteLength(text)}\r\n${text}\r\n`;
}

function encodeArray(values) {
  return `*${values.length}\r\n${values.map(encodeBulk).join('')}`;
}

function parseRespCommand(buffer) {
  if (buffer.length === 0) return null;
  if (buffer[0] !== 42) return null;
  const headerEnd = buffer.indexOf('\r\n');
  if (headerEnd === -1) return null;
  const count = Number(buffer.subarray(1, headerEnd).toString('utf8'));
  if (!Number.isInteger(count) || count < 1) return null;
  let offset = headerEnd + 2;
  const args = [];
  for (let index = 0; index < count; index += 1) {
    if (buffer[offset] !== 36) return null;
    const lengthEnd = buffer.indexOf('\r\n', offset);
    if (lengthEnd === -1) return null;
    const length = Number(buffer.subarray(offset + 1, lengthEnd).toString('utf8'));
    if (!Number.isInteger(length) || length < 0) return null;
    const start = lengthEnd + 2;
    const end = start + length;
    if (buffer.length < end + 2) return null;
    args.push(buffer.subarray(start, end).toString('utf8'));
    offset = end + 2;
  }
  return { args, rest: buffer.subarray(offset) };
}

function createFakeRedisBroker() {
  const clients = new Set();
  const server = net.createServer((socket) => {
    const client = { socket, subscribed: new Set() };
    clients.add(client);
    let buffer = Buffer.alloc(0);

    const sendMessage = (channel, message) => {
      if (socket.destroyed) return;
      socket.write(`*3\r\n$7\r\nmessage\r\n${encodeBulk(channel)}${encodeBulk(message)}`);
    };
    client.sendMessage = sendMessage;

    const handle = (args) => {
      const command = args[0].toUpperCase();
      if (command === 'PING') return socket.write('+PONG\r\n');
      if (command === 'CLIENT' || command === 'SELECT') return socket.write('+OK\r\n');
      if (command === 'QUIT') {
        socket.write('+OK\r\n');
        socket.end();
        return undefined;
      }
      if (command === 'SUBSCRIBE') {
        for (const channel of args.slice(1)) {
          client.subscribed.add(channel);
          socket.write(
            `*3\r\n$9\r\nsubscribe\r\n${encodeBulk(channel)}:${client.subscribed.size}\r\n`,
          );
        }
        return undefined;
      }
      if (command === 'UNSUBSCRIBE') {
        const channels =
          args.length > 1 ? args.slice(1) : [...client.subscribed];
        for (const channel of channels) {
          client.subscribed.delete(channel);
          socket.write(`*3\r\n$11\r\nunsubscribe\r\n${encodeBulk(channel)}:0\r\n`);
        }
        return undefined;
      }
      if (command === 'PUBLISH') {
        const [, channel, message] = args;
        let delivered = 0;
        for (const subscriber of clients) {
          if (subscriber.subscribed.has(channel)) {
            subscriber.sendMessage(channel, message);
            delivered += 1;
          }
        }
        socket.write(`:${delivered}\r\n`);
        return undefined;
      }
      socket.write(`-ERR unknown command '${command}'\r\n`);
      return undefined;
    };

    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      let parsed = parseRespCommand(buffer);
      while (parsed) {
        buffer = parsed.rest;
        handle(parsed.args);
        parsed = parseRespCommand(buffer);
      }
    });
    socket.on('close', () => clients.delete(client));
    socket.on('error', () => clients.delete(client));
  });

  return {
    async start() {
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const address = server.address();
      return `redis://127.0.0.1:${address.port}`;
    },
    async close() {
      for (const client of clients) client.socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

function listenHttp() {
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('ok');
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({ server, url: `ws://127.0.0.1:${address.port}/ws?matchId=demo&since=0` });
    });
  });
}

function connectClient(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    socket.once('open', () => resolve(socket));
    socket.once('error', reject);
  });
}

function nextMessage(socket, timeoutMs = 2000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for WebSocket message')), timeoutMs);
    socket.once('message', (data) => {
      clearTimeout(timer);
      resolve(JSON.parse(data.toString('utf8')));
    });
  });
}

describe('G1 Redis Pub/Sub bridge across two instances', () => {
  const cleanup = [];

  afterEach(async () => {
    while (cleanup.length > 0) {
      const task = cleanup.pop();
      try {
        await task();
      } catch {
        continue;
      }
    }
  });

  it('fans out events between two WebSocket instances without duplicates and tracks remote presence', async () => {
    const broker = createFakeRedisBroker();
    cleanup.push(() => broker.close());
    const redisUrl = await broker.start();

    const hubA = new MatchHub();
    const hubB = new MatchHub();
    const bridgeA = createRedisEventBridge({ url: redisUrl, hub: hubA, logger: silentLogger });
    const bridgeB = createRedisEventBridge({ url: redisUrl, hub: hubB, logger: silentLogger });
    cleanup.push(() => bridgeA.close());
    cleanup.push(() => bridgeB.close());
    expect(await bridgeA.start()).toBe(true);
    expect(await bridgeB.start()).toBe(true);

    const instanceA = await listenHttp();
    const instanceB = await listenHttp();
    const wsA = attachWebSocketServer(instanceA.server, { hub: hubA, logger: silentLogger });
    const wsB = attachWebSocketServer(instanceB.server, { hub: hubB, logger: silentLogger });
    cleanup.push(() => new Promise((resolve) => instanceA.server.close(resolve)));
    cleanup.push(() => new Promise((resolve) => instanceB.server.close(resolve)));
    cleanup.push(() => wsA.close());
    cleanup.push(() => wsB.close());

    const clientA = await connectClient(instanceA.url);
    const clientB = await connectClient(instanceB.url);
    cleanup.push(async () => clientA.close());
    cleanup.push(async () => clientB.close());

    await vi.waitFor(() => {
      expect(hubA.localCount('demo')).toBe(1);
      expect(hubB.localCount('demo')).toBe(1);
      expect(hubA.count('demo')).toBe(2);
      expect(hubB.count('demo')).toBe(2);
    });

    const fromA = nextMessage(clientA);
    const remoteA = nextMessage(clientB);
    bridgeA.publish('demo', { type: 'ball', seq: 7, matchId: 'demo' });
    expect(await fromA).toEqual({ type: 'ball', seq: 7, matchId: 'demo' });
    expect(await remoteA).toEqual({ type: 'ball', seq: 7, matchId: 'demo' });

    const fromB = nextMessage(clientB);
    const remoteB = nextMessage(clientA);
    bridgeB.publish('demo', { type: 'chat', message: { id: 'm1', text: 'hello' } });
    expect(await fromB).toEqual({ type: 'chat', message: { id: 'm1', text: 'hello' } });
    expect(await remoteB).toEqual({ type: 'chat', message: { id: 'm1', text: 'hello' } });

    const extraA = vi.fn();
    const extraB = vi.fn();
    clientA.on('message', extraA);
    clientB.on('message', extraB);
    bridgeA.publish('demo', { type: 'leaderboard', leaderboard: [] });
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(extraA).toHaveBeenCalledTimes(1);
    expect(extraB).toHaveBeenCalledTimes(1);

    clientB.close();
    await vi.waitFor(() => {
      expect(hubB.localCount('demo')).toBe(0);
      expect(hubA.count('demo')).toBe(1);
    });

    await bridgeA.close();
    await bridgeB.close();
    await vi.waitFor(() => {
      expect(hubA.count('demo')).toBe(1);
    });
  });

  it('fans out user notifications to the same user on another instance without duplicates', async () => {
    const broker = createFakeRedisBroker();
    cleanup.push(() => broker.close());
    const redisUrl = await broker.start();

    const hubA = new MatchHub();
    const hubB = new MatchHub();
    const bridgeA = createRedisEventBridge({ url: redisUrl, hub: hubA, logger: silentLogger });
    const bridgeB = createRedisEventBridge({ url: redisUrl, hub: hubB, logger: silentLogger });
    cleanup.push(() => bridgeA.close());
    cleanup.push(() => bridgeB.close());
    expect(await bridgeA.start()).toBe(true);
    expect(await bridgeB.start()).toBe(true);

    const makeClient = (sink) => ({
      ws: {
        readyState: 1,
        send: (data) => sink.push(JSON.parse(data)),
      },
      replaying: false,
    });
    const localA = [];
    const localB = [];
    const otherB = [];
    hubA.addUser('user-1', makeClient(localA));
    hubB.addUser('user-1', makeClient(localB));
    hubB.addUser('user-2', makeClient(otherB));

    const notification = {
      type: 'notification',
      notification: { id: 'n-1', title: 'Wicket!', body: 'Batter is out.' },
    };
    expect(bridgeA.publishUser('user-1', notification)).toBe(1);
    expect(localA).toEqual([notification]);
    await vi.waitFor(() => {
      expect(localB).toEqual([notification]);
    });
    expect(otherB).toEqual([]);

    const directB = { type: 'notification_ready', at: '2026-12-27T10:00:00.000Z' };
    expect(bridgeB.publishUser('user-2', directB)).toBe(1);
    expect(otherB).toEqual([directB]);
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(localA).toEqual([notification]);
    expect(localB).toEqual([notification]);
  });

  it('keeps local delivery working when Redis is unavailable', async () => {
    const hub = new MatchHub();
    const delivered = [];
    const fakeClient = { ws: { readyState: 1, send: (data) => delivered.push(data) }, replaying: false };
    hub.add('demo', fakeClient);
    const bridge = createRedisEventBridge({
      url: 'redis://127.0.0.1:1',
      hub,
      logger: silentLogger,
      connectTimeoutMs: 200,
    });
    cleanup.push(() => bridge.close());

    const ready = await bridge.start();
    expect(ready).toBe(false);
    expect(bridge.isReady()).toBe(false);
    expect(hub.count('demo')).toBe(1);

    bridge.publish('demo', { type: 'ball', seq: 1 });
    expect(delivered.map((item) => JSON.parse(item))).toEqual([{ type: 'ball', seq: 1 }]);
  }, 10000);
});
