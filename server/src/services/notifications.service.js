import { logger as defaultLogger } from '../utils/logger.js';

export class NotificationsError extends Error {
  constructor(message, { status = 400 } = {}) {
    super(message);
    this.name = 'NotificationsError';
    this.status = status;
  }
}

const SOURCES = new Set(['simulated', 'external']);
const MAX_MATCH_ID = 128;
const PREFERENCE_KEYS = [
  'wickets',
  'boundaries',
  'innings_end',
  'match_start',
  'result',
  'browser_alerts',
];
const EVENT_PREFERENCE_KEYS = {
  wicket: 'wickets',
  boundary: 'boundaries',
  innings_end: 'innings_end',
  match_start: 'match_start',
  result: 'result',
};

function cleanMatchId(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function overLabel(balls) {
  const number = Number(balls) || 0;
  return `${Math.floor(number / 6)}.${number % 6}`;
}

function latestBoundaryText(batter, runs) {
  if (runs === 6) return `${batter} hit a six.`;
  if (runs === 4) return `${batter} hit a four.`;
  return `${batter} scored ${runs}.`;
}

export function eventsFromPublishedEvent(payload, meta = null) {
  const events = [];
  if (!payload || typeof payload !== 'object') return events;

  if (payload.type === 'ball') {
    const matchId = payload.matchId ?? payload.match_id;
    const gameNo = payload.game_no ?? 1;
    const innings = payload.innings ?? 1;
    const seq = payload.seq ?? payload.ball?.seq ?? 'latest';
    const batter = payload.batter ?? 'Batter';
    const runs = Number(payload.total_runs ?? payload.runs ?? 0);
    const batterRuns = Number(payload.batter_runs ?? runs);
    const wicket = Boolean(payload.wicket ?? payload.is_wicket);

    if (Number(payload.over) === 1 && Number(payload.ball) === 1) {
      events.push({
        matchId,
        source: 'simulated',
        event_type: 'match_start',
        event_key: `match_start:${gameNo}:${innings}`,
        title: 'Match started',
        body: `Innings ${innings} is under way.`,
        data: { game_no: gameNo, innings },
      });
    }

    if (wicket) {
      events.push({
        matchId,
        source: 'simulated',
        event_type: 'wicket',
        event_key: `ball:${gameNo}:${innings}:${seq}:wicket`,
        title: 'Wicket!',
        body: `${batter} is out.`,
        data: {
          game_no: gameNo,
          innings,
          over: payload.over ?? null,
          ball: payload.ball ?? null,
          batter,
          bowler: payload.bowler ?? null,
          wicket_type: payload.wicket_type ?? null,
        },
      });
    } else if (batterRuns === 4 || batterRuns === 6) {
      events.push({
        matchId,
        source: 'simulated',
        event_type: 'boundary',
        event_key: `ball:${gameNo}:${innings}:${seq}:boundary`,
        title: batterRuns === 6 ? 'Six!' : 'Four!',
        body: latestBoundaryText(batter, batterRuns),
        data: {
          game_no: gameNo,
          innings,
          over: payload.over ?? null,
          ball: payload.ball ?? null,
          batter,
          bowler: payload.bowler ?? null,
          runs: batterRuns,
        },
      });
    }

    if (meta?.inningsEnded && !meta?.gameEnded) {
      events.push({
        matchId,
        source: 'simulated',
        event_type: 'innings_end',
        event_key: `innings_end:${gameNo}:${innings}`,
        title: 'Innings complete',
        body: `Innings ${innings} has ended.`,
        data: { game_no: gameNo, innings },
      });
    }
    if (meta?.gameEnded) {
      events.push({
        matchId,
        source: 'simulated',
        event_type: 'result',
        event_key: `result:${gameNo}`,
        title: 'Match completed',
        body: `Game ${gameNo} has been completed.`,
        data: { game_no: gameNo },
      });
    }
    return events.filter((event) => event.matchId);
  }

  if (payload.type === 'external_match') {
    const matchId = payload.matchId;
    if (!matchId) return events;
    const latestScore = Array.isArray(payload.score) ? payload.score.at(-1) : null;
    const latestBall = payload.latest_ball ?? null;
    const innings = payload.innings ?? latestScore?.inning ?? null;
    const matchLabel = payload.name ?? 'Match';

    if (payload.status === 'completed' && latestScore) {
      events.push({
        matchId,
        source: 'external',
        event_type: 'result',
        event_key: `result:${latestScore.inning ?? latestScore.team ?? 'final'}:${latestScore.runs ?? 0}:${latestScore.wickets ?? 0}:${latestScore.overs ?? '0'}`,
        title: `${matchLabel} completed`,
        body: payload.provider_status || `${latestScore.team ?? 'Match'} finished on ${latestScore.runs ?? 0}/${latestScore.wickets ?? 0}.`,
        data: { status: payload.status, score: latestScore },
      });
      return events;
    }

    if (payload.status !== 'live') return events;
    events.push({
      matchId,
      source: 'external',
      event_type: 'match_start',
      event_key: `match_start:${matchId}`,
      title: 'Match started',
      body: `${matchLabel} is live.`,
      data: { status: payload.status, innings },
    });
    if (!latestBall) return events;
    const ballId =
      latestBall.id ??
      `${latestBall.inning ?? innings ?? ''}:${latestBall.over ?? ''}:${latestBall.batter ?? ''}:${latestBall.bowler ?? ''}:${latestBall.runs ?? 0}:${latestBall.wickets ?? 0}`;
    const runs = Number(latestBall.runs) || 0;
    const wicket = Boolean(latestBall.wicket || Number(latestBall.wickets) > 0 || /\bout\b/i.test(String(latestBall.commentary ?? '')));
    if (wicket) {
      events.push({
        matchId,
        source: 'external',
        event_type: 'wicket',
        event_key: `external_ball:${ballId}:wicket`,
        title: 'Wicket!',
        body: latestBall.commentary || `${latestBall.batter || 'Batter'} is out.`,
        data: { innings, over: latestBall.over ?? null, batter: latestBall.batter ?? null, bowler: latestBall.bowler ?? null },
      });
    } else if (runs === 4 || runs === 6) {
      events.push({
        matchId,
        source: 'external',
        event_type: 'boundary',
        event_key: `external_ball:${ballId}:boundary`,
        title: runs === 6 ? 'Six!' : 'Four!',
        body: latestBall.commentary || latestBoundaryText(latestBall.batter || 'Batter', runs),
        data: { innings, over: latestBall.over ?? null, batter: latestBall.batter ?? null, bowler: latestBall.bowler ?? null, runs },
      });
    }
    return events;
  }

  return events;
}

export function createNotificationsService({
  pool,
  repository,
  matchesRepository = null,
  externalMatchesRepository = null,
  hub = null,
  publishUser = null,
  logger = defaultLogger,
  now = () => new Date(),
} = {}) {
  if (!pool || typeof pool.query !== 'function') {
    throw new Error('createNotificationsService requires a database pool');
  }
  if (!repository) {
    throw new Error('createNotificationsService requires a notifications repository');
  }

  async function resolveMatch(matchId, source) {
    if (source === 'simulated') {
      if (typeof matchesRepository?.findMatch !== 'function') return { ok: true };
      const match = await matchesRepository.findMatch(matchId);
      return match ? { ok: true, match } : { ok: false };
    }
    if (typeof externalMatchesRepository?.findById !== 'function') return { ok: true };
    const match = await externalMatchesRepository.findById(matchId);
    return match ? { ok: true, match } : { ok: false };
  }

  async function listFollows(userId) {
    return repository.listFollows(userId);
  }

  async function getFollowState(userId, matchId) {
    const id = cleanMatchId(matchId);
    if (!id) throw new NotificationsError('match_id is required');
    const follows = await repository.findByUserAndMatch(userId, id);
    return { following: follows.length > 0, follows };
  }

  async function followMatch(userId, body = {}) {
    const matchId = cleanMatchId(body.match_id ?? body.matchId);
    const source = body.source ?? 'simulated';
    if (!matchId || matchId.length > MAX_MATCH_ID) {
      throw new NotificationsError('A valid match_id is required');
    }
    if (!SOURCES.has(source)) {
      throw new NotificationsError('source must be simulated or external');
    }
    const resolved = await resolveMatch(matchId, source);
    if (!resolved.ok) throw new NotificationsError('Match not found', { status: 404 });
    const follow = await repository.addFollow(userId, matchId, source);
    return { following: true, follow };
  }

  async function unfollowMatch(userId, matchId, { source = null } = {}) {
    const id = cleanMatchId(matchId);
    if (!id) throw new NotificationsError('match_id is required');
    if (source !== null && !SOURCES.has(source)) {
      throw new NotificationsError('source must be simulated or external');
    }
    const removed = await repository.removeFollow(userId, id, source);
    return { following: false, removed };
  }

  async function toggleFollow(userId, body = {}) {
    const state = await getFollowState(userId, body.match_id ?? body.matchId);
    if (state.following) return unfollowMatch(userId, body.match_id ?? body.matchId);
    return followMatch(userId, body);
  }

  async function getPreferences(userId) {
    return repository.getPreferences(userId);
  }

  async function updatePreferences(userId, body = {}) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      throw new NotificationsError('Invalid notification preferences');
    }
    const updates = {};
    for (const key of PREFERENCE_KEYS) {
      if (body[key] !== undefined) {
        if (typeof body[key] !== 'boolean') {
          throw new NotificationsError(`${key} must be true or false`);
        }
        updates[key] = body[key];
      }
    }
    return repository.updatePreferences(userId, updates);
  }

  async function listNotifications(userId, { limit = 50, unreadOnly = false } = {}) {
    const numeric = Number(limit);
    const safeLimit = Number.isInteger(numeric) && numeric > 0 ? Math.min(numeric, 100) : 50;
    const notifications = await repository.listNotifications(userId, {
      limit: safeLimit,
      unreadOnly: Boolean(unreadOnly),
    });
    const unread = await repository.countUnread(userId);
    return { notifications, unread };
  }

  async function markRead(userId, notificationId) {
    const notification = await repository.markRead(userId, notificationId);
    if (!notification) throw new NotificationsError('Notification not found', { status: 404 });
    return { notification };
  }

  async function markAllRead(userId) {
    const updated = await repository.markAllRead(userId);
    return { updated };
  }

  async function emitToUser(userId, notification) {
    const message = { type: 'notification', notification };
    if (typeof publishUser === 'function') {
      const sent = publishUser(userId, message);
      return Number(sent) > 0;
    }
    if (!hub || typeof hub.broadcastUser !== 'function') return false;
    const sent = hub.broadcastUser(userId, message);
    return sent > 0;
  }

  async function dispatchEvent(event) {
    if (!event?.matchId || !event.event_type || !event.event_key) return { created: 0 };
    const followers = await repository.listFollowerPreferences(event.matchId);
    const preferenceKey = EVENT_PREFERENCE_KEYS[event.event_type] ?? event.event_type;
    const relevant = followers.filter(
      (follower) =>
        follower.source === event.source && follower[preferenceKey] !== false,
    );
    let created = 0;
    for (const follower of relevant) {
      try {
        const notification = await repository.createNotification({
          userId: follower.user_id,
          matchId: event.matchId,
          source: event.source,
          eventType: event.event_type,
          eventKey: event.event_key,
          title: event.title,
          body: event.body,
          data: event.data,
        });
        if (!notification) continue;
        created += 1;
        const delivered = await emitToUser(follower.user_id, notification);
        if (delivered) {
          const updated = await repository.markDelivered(notification.id);
          if (updated) Object.assign(notification, updated);
        }
      } catch (error) {
        logger.warn('Notification dispatch failed for follower', {
          matchId: event.matchId,
          eventType: event.event_type,
          message: error?.message,
        });
      }
    }
    return { created };
  }

  async function handlePublishedEvent(matchId, payload, meta = null) {
    try {
      const events = eventsFromPublishedEvent(payload, meta);
      for (const event of events) {
        if (!event.matchId) event.matchId = matchId;
        await dispatchEvent(event);
      }
      return { ok: true };
    } catch (error) {
      logger.warn('Notification event processing failed', {
        matchId,
        message: error?.message,
      });
      return { ok: false };
    }
  }

  async function emitWelcome(userId) {
    const message = {
      type: 'notification_ready',
      at: now() instanceof Date ? now().toISOString() : new Date(now()).toISOString(),
    };
    if (typeof publishUser === 'function') return Number(publishUser(userId, message)) || 0;
    if (!hub || typeof hub.broadcastUser !== 'function') return 0;
    return hub.broadcastUser(userId, message);
  }

  return {
    listFollows,
    getFollowState,
    followMatch,
    unfollowMatch,
    toggleFollow,
    getPreferences,
    updatePreferences,
    listNotifications,
    markRead,
    markAllRead,
    handlePublishedEvent,
    dispatchEvent,
    eventsFromPublishedEvent,
    emitWelcome,
  };
}
