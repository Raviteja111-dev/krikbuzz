import { describe, expect, it } from 'vitest';
import {
  eventsFromPublishedEvent,
  NotificationsError,
  createNotificationsService,
} from '../../server/src/services/notifications.service.js';

describe('notification event extraction from published payloads', () => {
  it('ignores empty or invalid payloads', () => {
    expect(eventsFromPublishedEvent(null)).toEqual([]);
    expect(eventsFromPublishedEvent(undefined)).toEqual([]);
    expect(eventsFromPublishedEvent('ball')).toEqual([]);
    expect(eventsFromPublishedEvent({ type: 'unknown' })).toEqual([]);
    expect(eventsFromPublishedEvent({ type: 'ball', runs: 4 })).toEqual([]);
  });

  it('derives match_start, boundary and wicket events for simulated balls', () => {
    const start = eventsFromPublishedEvent({
      type: 'ball',
      matchId: 'live-2',
      game_no: 2,
      innings: 1,
      seq: 1,
      over: 1,
      ball: 1,
      batter: 'Rohan Mehta',
      bowler: 'Imran Khan',
      batter_runs: 4,
      total_runs: 4,
    });
    expect(start.map((event) => event.event_type)).toEqual(['match_start', 'boundary']);
    expect(start[0]).toMatchObject({
      matchId: 'live-2',
      source: 'simulated',
      event_key: 'match_start:2:1',
      title: 'Match started',
    });
    expect(start[1]).toMatchObject({
      event_type: 'boundary',
      event_key: 'ball:2:1:1:boundary',
      title: 'Four!',
      body: 'Rohan Mehta hit a four.',
      data: {
        game_no: 2,
        innings: 1,
        over: 1,
        ball: 1,
        batter: 'Rohan Mehta',
        bowler: 'Imran Khan',
        runs: 4,
      },
    });

    const six = eventsFromPublishedEvent({
      type: 'ball',
      matchId: 'live-2',
      seq: 9,
      over: 4,
      ball: 3,
      batter: 'Rohan Mehta',
      runs: 1,
      batter_runs: 6,
    });
    expect(six).toHaveLength(1);
    expect(six[0]).toMatchObject({
      event_type: 'boundary',
      title: 'Six!',
      body: 'Rohan Mehta hit a six.',
    });

    const single = eventsFromPublishedEvent({
      type: 'ball',
      matchId: 'live-2',
      seq: 10,
      over: 4,
      ball: 4,
      batter: 'Rohan Mehta',
      runs: 1,
    });
    expect(single).toEqual([]);
  });

  it('emits wicket, innings_end and result events with distinct event keys', () => {
    const wicket = eventsFromPublishedEvent(
      {
        type: 'ball',
        matchId: 'live-2',
        game_no: 1,
        innings: 2,
        seq: 42,
        over: 12,
        ball: 5,
        batter: 'Kabir Rao',
        bowler: 'Imran Khan',
        wicket: true,
        wicket_type: 'caught',
        batter_runs: 4,
      },
      { inningsEnded: true, gameEnded: false },
    );
    expect(wicket.map((event) => event.event_type)).toEqual(['wicket', 'innings_end']);
    expect(wicket[0]).toMatchObject({
      event_key: 'ball:1:2:42:wicket',
      title: 'Wicket!',
      body: 'Kabir Rao is out.',
      data: {
        game_no: 1,
        innings: 2,
        over: 12,
        ball: 5,
        batter: 'Kabir Rao',
        bowler: 'Imran Khan',
        wicket_type: 'caught',
      },
    });
    expect(wicket[1]).toMatchObject({
      event_key: 'innings_end:1:2',
      title: 'Innings complete',
    });

    const result = eventsFromPublishedEvent(
      {
        type: 'ball',
        matchId: 'live-2',
        game_no: 3,
        innings: 2,
        seq: 120,
        over: 20,
        ball: 6,
        batter: 'Kabir Rao',
      },
      { inningsEnded: true, gameEnded: true },
    );
    expect(result.map((event) => event.event_type)).toEqual(['result']);
    expect(result[0]).toMatchObject({
      event_key: 'result:3',
      title: 'Match completed',
      body: 'Game 3 has been completed.',
    });
  });

  it('derives external match_start, latest-ball boundary/wicket and result events', () => {
    const liveBase = {
      type: 'external_match',
      matchId: 'ext-1',
      name: 'India vs Australia',
      status: 'live',
      innings: 2,
      score: [{ team: 'Australia', inning: 'Australia Innings', runs: 120, wickets: 4, overs: '14' }],
    };

    const boundary = eventsFromPublishedEvent({
      ...liveBase,
      latest_ball: {
        id: 'ball-7',
        runs: 4,
        wickets: 0,
        over: '14.1',
        batter: 'G Maxwell',
        bowler: 'J Bumrah',
        commentary: 'FOUR!',
      },
    });
    expect(boundary.map((event) => event.event_type)).toEqual(['match_start', 'boundary']);
    expect(boundary[0]).toMatchObject({
      source: 'external',
      event_key: 'match_start:ext-1',
      body: 'India vs Australia is live.',
      data: { innings: 2 },
    });
    expect(boundary[1]).toMatchObject({
      event_type: 'boundary',
      event_key: 'external_ball:ball-7:boundary',
      title: 'Four!',
      body: 'FOUR!',
      data: { runs: 4, batter: 'G Maxwell', bowler: 'J Bumrah' },
    });

    const wicket = eventsFromPublishedEvent({
      ...liveBase,
      latest_ball: {
        runs: 0,
        wickets: 1,
        over: '14.2',
        batter: 'G Maxwell',
        bowler: 'J Bumrah',
        commentary: 'OUT! Caught at long-on.',
      },
    });
    expect(wicket.map((event) => event.event_type)).toEqual(['match_start', 'wicket']);
    expect(wicket[1].event_key).toBe(
      'external_ball:2:14.2:G Maxwell:J Bumrah:0:1:wicket',
    );
    expect(wicket[1].body).toBe('OUT! Caught at long-on.');

    const plainBall = eventsFromPublishedEvent({
      ...liveBase,
      latest_ball: {
        id: 'ball-8',
        runs: 2,
        wickets: 0,
        over: '14.3',
        batter: 'G Maxwell',
        bowler: 'J Bumrah',
      },
    });
    expect(plainBall.map((event) => event.event_type)).toEqual(['match_start']);

    const noNewInnings = eventsFromPublishedEvent({
      ...liveBase,
      latest_ball: null,
    });
    expect(noNewInnings.map((event) => event.event_type)).toEqual(['match_start']);

    const completed = eventsFromPublishedEvent({
      type: 'external_match',
      matchId: 'ext-1',
      name: 'India vs Australia',
      status: 'completed',
      provider_status: 'India won by 12 runs',
      score: [{ team: 'Australia', inning: 'Australia Innings', runs: 168, wickets: 9, overs: '20' }],
      latest_ball: { id: 'ball-120', runs: 1, wickets: 1 },
    });
    expect(completed).toHaveLength(1);
    expect(completed[0]).toMatchObject({
      source: 'external',
      event_type: 'result',
      event_key: 'result:Australia Innings:168:9:20',
      title: 'India vs Australia completed',
      body: 'India won by 12 runs',
    });

    expect(
      eventsFromPublishedEvent({
        type: 'external_match',
        matchId: 'ext-1',
        status: 'upcoming',
        score: [],
      }),
    ).toEqual([]);
    expect(
      eventsFromPublishedEvent({ type: 'external_match', status: 'live' }),
    ).toEqual([]);
  });
});

describe('notifications service input validation and welcome heartbeat', () => {
  function createFakeRepository(overrides = {}) {
    return {
      listFollows: async () => [],
      findByUserAndMatch: async () => [],
      addFollow: async (userId, matchId, source) => ({ match_id: matchId, source, user_id: userId }),
      removeFollow: async () => [],
      getPreferences: async () => ({ wickets: true }),
      updatePreferences: async () => ({ wickets: true }),
      listFollowerPreferences: async () => [],
      createNotification: async () => null,
      markDelivered: async () => null,
      listNotifications: async () => [],
      countUnread: async () => 0,
      markRead: async () => null,
      markAllRead: async () => 0,
      ...overrides,
    };
  }

  function createFakePool() {
    return { query: async () => ({ rows: [] }) };
  }

  it('validates follow, preference, list and read inputs', async () => {
    const service = createNotificationsService({
      pool: createFakePool(),
      repository: createFakeRepository(),
      logger: { debug() {}, info() {}, warn() {}, error() {} },
    });

    await expect(service.followMatch('u1', { match_id: '   ' })).rejects.toBeInstanceOf(
      NotificationsError,
    );
    await expect(
      service.followMatch('u1', { match_id: 'x'.repeat(129) }),
    ).rejects.toBeInstanceOf(NotificationsError);
    await expect(
      service.followMatch('u1', { match_id: 'demo', source: 'other' }),
    ).rejects.toBeInstanceOf(NotificationsError);
    await expect(service.getFollowState('u1', '')).rejects.toBeInstanceOf(NotificationsError);
    await expect(
      service.unfollowMatch('u1', 'demo', { source: 'other' }),
    ).rejects.toBeInstanceOf(NotificationsError);
    await expect(service.updatePreferences('u1', null)).rejects.toBeInstanceOf(
      NotificationsError,
    );
    await expect(service.updatePreferences('u1', [])).rejects.toBeInstanceOf(
      NotificationsError,
    );
    await expect(
      service.updatePreferences('u1', { wickets: 'yes' }),
    ).rejects.toBeInstanceOf(NotificationsError);
    await expect(service.markRead('u1', 'missing')).rejects.toMatchObject({
      status: 404,
    });

    const listed = await service.listNotifications('u1', { limit: 500, unreadOnly: true });
    expect(listed).toEqual({ notifications: [], unread: 0 });
  });

  it('emits a welcome heartbeat through publishUser and falls back to local hub', async () => {
    const publishUser = () => 2;
    const broadcastUser = () => 1;
    const now = () => new Date('2026-12-27T10:00:00.000Z');
    const withBridge = createNotificationsService({
      pool: createFakePool(),
      repository: createFakeRepository(),
      publishUser,
      logger: { debug() {}, info() {}, warn() {}, error() {} },
      now,
    });
    expect(await withBridge.emitWelcome('u1')).toBe(2);

    const withHub = createNotificationsService({
      pool: createFakePool(),
      repository: createFakeRepository(),
      hub: { broadcastUser },
      logger: { debug() {}, info() {}, warn() {}, error() {} },
      now,
    });
    expect(await withHub.emitWelcome('u1')).toBe(1);

    const noTransport = createNotificationsService({
      pool: createFakePool(),
      repository: createFakeRepository(),
      logger: { debug() {}, info() {}, warn() {}, error() {} },
    });
    expect(await noTransport.emitWelcome('u1')).toBe(0);
  });
});
