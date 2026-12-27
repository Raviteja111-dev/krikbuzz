import { randomUUID } from 'node:crypto';
import { createClient } from 'redis';
import { logger as defaultLogger } from '../utils/logger.js';

const EVENT_CHANNEL = 'krikbuzz:events';
const PRESENCE_CHANNEL = 'krikbuzz:presence';
const USER_CHANNEL = 'krikbuzz:user-notifications';

export function createRedisEventBridge({
  url,
  hub,
  logger = defaultLogger,
  channel = EVENT_CHANNEL,
  presenceChannel = PRESENCE_CHANNEL,
  userChannel = USER_CHANNEL,
  instanceId = randomUUID(),
  connectTimeoutMs = 5000,
} = {}) {
  if (!url) throw new Error('createRedisEventBridge requires a Redis URL');
  if (!hub) throw new Error('createRedisEventBridge requires a MatchHub');

  const origin = String(instanceId);
  let publisher = null;
  let subscriber = null;
  let started = false;
  let ready = false;
  let closed = false;

  function clientOptions() {
    return {
      url,
      RESP: 2,
      disableOfflineQueue: true,
      socket: {
        connectTimeout: connectTimeoutMs,
        reconnectStrategy: (retries) =>
          retries >= 3 ? new Error('Redis reconnect limit reached') : Math.min(100 * (retries + 1), 1000),
      },
    };
  }

  function logClientError(label) {
    return (error) => {
      logger.warn('Redis client error', { label, message: error?.message });
    };
  }

  function handleEventMessage(message) {
    let envelope;
    try {
      envelope = JSON.parse(message);
    } catch (error) {
      logger.warn('Redis event payload invalid', { message: error?.message });
      return;
    }
    if (!envelope || typeof envelope.matchId !== 'string') return;
    if (envelope.origin === origin) return;
    hub.broadcast(envelope.matchId, envelope.payload);
  }

  function handlePresenceMessage(message) {
    let presence;
    try {
      presence = JSON.parse(message);
    } catch (error) {
      logger.warn('Redis presence payload invalid', { message: error?.message });
      return;
    }
    if (!presence || typeof presence.matchId !== 'string') return;
    if (typeof presence.origin !== 'string' || presence.origin === origin) return;
    hub.setRemoteCount(presence.matchId, presence.origin, Number(presence.count));
  }

  function handleUserMessage(message) {
    let envelope;
    try {
      envelope = JSON.parse(message);
    } catch (error) {
      logger.warn('Redis user notification payload invalid', { message: error?.message });
      return;
    }
    if (!envelope || typeof envelope.userId !== 'string') return;
    if (envelope.origin === origin) return;
    if (typeof hub.broadcastUser === 'function') {
      hub.broadcastUser(envelope.userId, envelope.payload);
    }
  }

  function publishEvent(matchId, payload) {
    hub.broadcast(matchId, payload);
    if (!ready || !publisher?.isReady) return;
    publisher
      .publish(channel, JSON.stringify({ origin, matchId, payload }))
      .catch((error) => {
        logger.warn('Redis publish failed; local delivery kept', {
          matchId,
          message: error?.message,
        });
      });
  }

  function publishUser(userId, payload) {
    const local =
      typeof hub.broadcastUser === 'function' ? hub.broadcastUser(userId, payload) : 0;
    if (!ready || !publisher?.isReady) return local;
    publisher
      .publish(userChannel, JSON.stringify({ origin, userId: String(userId), payload }))
      .catch((error) => {
        logger.warn('Redis user notification publish failed; local delivery kept', {
          message: error?.message,
        });
      });
    return local;
  }

  function publishPresence(matchId, localCount) {
    if (!ready || !publisher?.isReady) return;
    publisher
      .publish(presenceChannel, JSON.stringify({ origin, matchId, count: localCount }))
      .catch((error) => {
        logger.warn('Redis presence publish failed', { matchId, message: error?.message });
      });
  }

  async function closeClients() {
    for (const client of [subscriber, publisher]) {
      if (!client) continue;
      try {
        if (client.isOpen) await client.quit();
      } catch {
        try {
          client.disconnect();
        } catch {
          logger.warn('Redis client disconnect failed');
        }
      }
    }
    subscriber = null;
    publisher = null;
    ready = false;
  }

  async function start() {
    if (started) return ready;
    started = true;
    publisher = createClient(clientOptions());
    subscriber = publisher.duplicate();
    publisher.on('error', logClientError('publisher'));
    subscriber.on('error', logClientError('subscriber'));

    try {
      await publisher.connect();
      await subscriber.connect();
      await subscriber.subscribe(channel, handleEventMessage);
      await subscriber.subscribe(presenceChannel, handlePresenceMessage);
      await subscriber.subscribe(userChannel, handleUserMessage);
      ready = true;
      hub.setCountListener((matchId, localCount) => publishPresence(matchId, localCount));
      for (const matchId of hub.activeMatches()) {
        publishPresence(matchId, hub.localCount(matchId));
      }
      logger.info('Redis pub/sub bridge ready', {
        channel,
        presenceChannel,
        userChannel,
        instanceId: origin,
      });
      return true;
    } catch (error) {
      logger.warn('Redis pub/sub unavailable; using local-only delivery', {
        message: error?.message,
      });
      ready = false;
      await closeClients();
      return false;
    }
  }

  async function close() {
    if (closed) return;
    closed = true;
    hub.setCountListener(null);
    if (ready && publisher?.isReady) {
      for (const matchId of hub.activeMatches()) {
        try {
          await publisher.publish(
            presenceChannel,
            JSON.stringify({ origin, matchId, count: 0 }),
          );
        } catch {
          logger.warn('Redis presence cleanup failed', { matchId });
        }
      }
    }
    await closeClients();
  }

  return {
    instanceId: origin,
    channel,
    presenceChannel,
    userChannel,
    start,
    close,
    publish: publishEvent,
    publishUser,
    isReady: () => ready,
  };
}
