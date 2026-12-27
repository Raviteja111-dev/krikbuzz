import { randomUUID } from 'node:crypto';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { runSeed } from '../../server/src/db/seed.js';
import { createMatchesRepository } from '../../server/src/repositories/matches.repository.js';
import { createExternalMatchesRepository } from '../../server/src/repositories/externalMatches.repository.js';
import { createNotificationsRepository } from '../../server/src/repositories/notifications.repository.js';
import { createNotificationsService } from '../../server/src/services/notifications.service.js';
import { createApp } from '../../server/src/app.js';
import { parseEnv } from '../../server/src/config/env.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };
const missingStaticDir = path.resolve('tests', '.missing-static-dir');
const testConfig = parseEnv({ NODE_ENV: 'test' });

async function addUser(db, label, role = 'fan') {
  const id = randomUUID();
  const name = `${label} User`;
  const email = `${label.toLowerCase()}-${id.slice(0, 8)}@example.com`;
  await db.query('insert into auth.users (id) values ($1)', [id]);
  await db.query(
    'insert into profiles (id, name, email, role) values ($1, $2, $3, $4)',
    [id, name, email, role],
  );
  return { id, name, email, role };
}

function createFakeAuth(users) {
  return {
    signup: vi.fn(),
    login: vi.fn(),
    getUserFromToken: vi.fn(async (token) => {
      const user = users[token];
      if (!user) {
        const error = new Error('Invalid or expired token.');
        error.name = 'AuthError';
        error.status = 401;
        throw error;
      }
      return user;
    }),
  };
}

async function insertExternalMatch(db, overrides = {}) {
  const result = await db.query(
    `insert into external_matches (
       provider, provider_match_id, name, match_type, status, provider_status, venue,
       match_date, start_time, teams, score, series_id, series_name
     ) values (
       $1, $2, $3, $4, $5, $6, $7,
       $8, $9, $10::jsonb, $11::jsonb, $12, $13
     ) returning id`,
    [
      overrides.provider ?? 'cricketdata',
      overrides.provider_match_id ?? `provider-${randomUUID().slice(0, 8)}`,
      overrides.name ?? 'India vs Australia',
      overrides.match_type ?? 't20',
      overrides.status ?? 'live',
      overrides.provider_status ?? 'Australia need 31 runs in 36 balls',
      overrides.venue ?? 'MCG',
      overrides.match_date ?? '2026-12-27',
      overrides.start_time ?? '2026-12-27T09:30:00.000Z',
      JSON.stringify(overrides.teams ?? ['India', 'Australia']),
      JSON.stringify(
        overrides.score ?? [
          { team: 'India', inning: 'India Innings', r: 150, w: 4, o: '16' },
          { team: 'Australia', inning: 'Australia Innings', r: 120, w: 4, o: '14' },
        ],
      ),
      overrides.series_id ?? 'bilateral-t20-2026',
      overrides.series_name ?? 'Bilateral T20 Series 2026',
    ],
  );
  return result.rows[0].id;
}

describe('match notifications API integration (PGlite)', () => {
  let testDb;
  let app;
  let notificationsService;
  let publishUser;
  let fanA;
  let fanB;
  let admin;
  let guest;

  beforeEach(async () => {
    testDb = await createTestDatabase();
    await runMigrations({ pool: testDb.pool, logger: silentLogger });
    await runSeed({ pool: testDb.pool, logger: silentLogger });
    const matchesRepo = createMatchesRepository(testDb.pool);
    const externalRepo = createExternalMatchesRepository(testDb.pool);
    const notificationsRepo = createNotificationsRepository(testDb.pool);
    publishUser = vi.fn(() => 1);
    notificationsService = createNotificationsService({
      pool: testDb.pool,
      repository: notificationsRepo,
      matchesRepository: matchesRepo,
      externalMatchesRepository: externalRepo,
      publishUser,
      logger: silentLogger,
    });
    fanA = await addUser(testDb.db, 'Asha');
    fanB = await addUser(testDb.db, 'Bhav');
    admin = await addUser(testDb.db, 'Admin', 'admin');
    guest = { id: randomUUID(), name: 'Guest User', email: 'guest@example.com', role: 'guest' };
    const authService = createFakeAuth({
      'fan-a': fanA,
      'fan-b': fanB,
      admin,
      guest,
    });
    app = createApp({
      config: testConfig,
      logger: silentLogger,
      staticDir: missingStaticDir,
      authService,
      matchesService: matchesRepo,
      externalMatchesService: {
        async getMatch(id) {
          return externalRepo.findById(id);
        },
        async getProviderStatus() {
          return { configured: true };
        },
      },
      notificationsService,
    });
  }, 120000);

  afterEach(async () => {
    await testDb?.close();
    testDb = null;
  });

  it('requires fan authentication for notification endpoints', async () => {
    expect((await request(app).get('/api/notifications')).status).toBe(401);
    expect((await request(app).get('/api/notifications/preferences')).status).toBe(401);
    expect((await request(app).post('/api/notifications/follows').send({ match_id: 'live-2' })).status).toBe(401);

    const guestPreferences = await request(app)
      .get('/api/notifications/preferences')
      .set('Authorization', 'Bearer guest');
    expect(guestPreferences.status).toBe(403);

    const adminList = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer admin');
    expect(adminList.status).toBe(200);
    expect(adminList.body).toEqual({ notifications: [], unread: 0 });
  });

  it('supports follow, toggle, unfollow and preference updates per user', async () => {
    const created = await request(app)
      .post('/api/notifications/follows')
      .set('Authorization', 'Bearer fan-a')
      .send({ match_id: 'live-2', source: 'simulated' });
    expect(created.status).toBe(201);
    expect(created.headers['cache-control']).toBe('no-store');
    expect(created.body).toMatchObject({
      following: true,
      follow: { match_id: 'live-2', source: 'simulated' },
    });
    expect(created.body.follow.created_at).toBeTruthy();

    const idempotent = await request(app)
      .post('/api/notifications/follows')
      .set('Authorization', 'Bearer fan-a')
      .send({ match_id: 'live-2', source: 'simulated' });
    expect(idempotent.status).toBe(201);
    expect(idempotent.body.follow.created_at).toEqual(created.body.follow.created_at);

    for (const [body, expected] of [
      [{}, 400],
      [{ match_id: '   ' }, 400],
      [{ match_id: 'live-2', source: 'other' }, 400],
      [{ match_id: 'missing-match', source: 'simulated' }, 404],
    ]) {
      const response = await request(app)
        .post('/api/notifications/follows')
        .set('Authorization', 'Bearer fan-a')
        .send(body);
      expect(response.status).toBe(expected);
    }

    const state = await request(app)
      .get('/api/notifications/follows/live-2')
      .set('Authorization', 'Bearer fan-a');
    expect(state.status).toBe(200);
    expect(state.body).toMatchObject({
      following: true,
      follows: [{ match_id: 'live-2', source: 'simulated' }],
    });

    const otherState = await request(app)
      .get('/api/notifications/follows/live-2')
      .set('Authorization', 'Bearer fan-b');
    expect(otherState.body).toEqual({ following: false, follows: [] });

    const toggledOff = await request(app)
      .post('/api/notifications/follows/toggle')
      .set('Authorization', 'Bearer fan-a')
      .send({ match_id: 'live-2' });
    expect(toggledOff.status).toBe(200);
    expect(toggledOff.body).toEqual({ following: false, removed: [expect.objectContaining({ match_id: 'live-2' })] });

    const toggledOn = await request(app)
      .post('/api/notifications/follows/toggle')
      .set('Authorization', 'Bearer fan-a')
      .send({ match_id: 'live-2' });
    expect(toggledOn.status).toBe(200);
    expect(toggledOn.body).toMatchObject({ following: true, follow: { match_id: 'live-2' } });

    const list = await request(app)
      .get('/api/notifications/follows')
      .set('Authorization', 'Bearer fan-a');
    expect(list.status).toBe(200);
    expect(list.body.follows).toHaveLength(1);
    expect(list.body.follows[0]).toMatchObject({ match_id: 'live-2', source: 'simulated' });

    const defaults = await request(app)
      .get('/api/notifications/preferences')
      .set('Authorization', 'Bearer fan-a');
    expect(defaults.status).toBe(200);
    expect(defaults.headers['cache-control']).toBe('no-store');
    expect(defaults.body.preferences).toMatchObject({
      wickets: true,
      boundaries: true,
      innings_end: true,
      match_start: true,
      result: true,
      browser_alerts: false,
    });

    for (const body of [{ wickets: 'yes' }, { boundaries: 1 }, { unknown: true, wickets: false }]) {
      const response = await request(app)
        .put('/api/notifications/preferences')
        .set('Authorization', 'Bearer fan-a')
        .send(body);
      if (body.unknown === undefined) expect(response.status).toBe(400);
      else expect(response.status).toBe(200);
    }
    const invalidArray = await request(app)
      .patch('/api/notifications/preferences')
      .set('Authorization', 'Bearer fan-a')
      .send(['wickets']);
    expect(invalidArray.status).toBe(400);

    const updated = await request(app)
      .patch('/api/notifications/preferences')
      .set('Authorization', 'Bearer fan-a')
      .send({ wickets: false, browser_alerts: true });
    expect(updated.status).toBe(200);
    expect(updated.body.preferences).toMatchObject({
      wickets: false,
      boundaries: true,
      browser_alerts: true,
    });

    const persisted = await request(app)
      .get('/api/notifications/preferences')
      .set('Authorization', 'Bearer fan-a');
    expect(persisted.body.preferences).toMatchObject({
      wickets: false,
      boundaries: true,
      browser_alerts: true,
    });
    const otherPreferences = await request(app)
      .get('/api/notifications/preferences')
      .set('Authorization', 'Bearer fan-b');
    expect(otherPreferences.body.preferences).toMatchObject({ wickets: true, browser_alerts: false });

    const badDelete = await request(app)
      .delete('/api/notifications/follows/live-2?source=other')
      .set('Authorization', 'Bearer fan-a');
    expect(badDelete.status).toBe(400);

    const removed = await request(app)
      .delete('/api/notifications/follows/live-2?source=simulated')
      .set('Authorization', 'Bearer fan-a');
    expect(removed.status).toBe(200);
    expect(removed.body).toMatchObject({ following: false });
    expect(removed.body.removed).toHaveLength(1);
    const empty = await request(app)
      .get('/api/notifications/follows')
      .set('Authorization', 'Bearer fan-a');
    expect(empty.body.follows).toEqual([]);
  });

  it('dispatches events to opted-in followers, dedupes keys, tracks delivery and enforces ownership on read', async () => {
    await testDb.db.query(
      `insert into match_follows (user_id, match_id, source)
       values ($1, 'live-2', 'simulated'), ($2, 'live-2', 'simulated')
       on conflict do nothing`,
      [fanA.id, fanB.id],
    );
    await request(app)
      .put('/api/notifications/preferences')
      .set('Authorization', 'Bearer fan-a')
      .send({ wickets: false, boundaries: true });
    await request(app)
      .put('/api/notifications/preferences')
      .set('Authorization', 'Bearer fan-b')
      .send({ wickets: true, boundaries: false });

    const boundaryPayload = {
      type: 'ball',
      matchId: 'live-2',
      game_no: 1,
      innings: 1,
      seq: 5,
      over: 3,
      ball: 2,
      batter: 'Rohan Mehta',
      bowler: 'Imran Khan',
      batter_runs: 4,
      runs: 4,
    };
    await notificationsService.handlePublishedEvent('live-2', boundaryPayload);
    expect(publishUser).toHaveBeenCalledTimes(1);
    expect(publishUser).toHaveBeenCalledWith(
      fanA.id,
      expect.objectContaining({
        type: 'notification',
        notification: expect.objectContaining({
          match_id: 'live-2',
          event_type: 'boundary',
          event_key: 'ball:1:1:5:boundary',
          title: 'Four!',
        }),
      }),
    );

    // Duplicate publish must not create or deliver a second notification.
    await notificationsService.handlePublishedEvent('live-2', boundaryPayload);
    expect(publishUser).toHaveBeenCalledTimes(1);

    const fanAList = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer fan-a');
    expect(fanAList.status).toBe(200);
    expect(fanAList.headers['cache-control']).toBe('no-store');
    expect(fanAList.body.unread).toBe(1);
    expect(fanAList.body.notifications).toHaveLength(1);
    expect(fanAList.body.notifications[0]).toMatchObject({
      match_id: 'live-2',
      source: 'simulated',
      event_type: 'boundary',
      title: 'Four!',
      body: 'Rohan Mehta hit a four.',
    });
    expect(fanAList.body.notifications[0].delivered_at).toBeTruthy();
    const fanANotificationId = fanAList.body.notifications[0].id;

    const fanBList = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer fan-b');
    expect(fanBList.body).toEqual({ notifications: [], unread: 0 });

    const wicketPayload = {
      type: 'ball',
      matchId: 'live-2',
      game_no: 1,
      innings: 1,
      seq: 6,
      over: 3,
      ball: 3,
      batter: 'Rohan Mehta',
      bowler: 'Imran Khan',
      wicket: true,
      wicket_type: 'caught',
    };
    await notificationsService.handlePublishedEvent('live-2', wicketPayload);
    expect(publishUser).toHaveBeenCalledTimes(2);
    expect(publishUser).toHaveBeenLastCalledWith(
      fanB.id,
      expect.objectContaining({
        notification: expect.objectContaining({
          event_type: 'wicket',
          event_key: 'ball:1:1:6:wicket',
          body: 'Rohan Mehta is out.',
        }),
      }),
    );

    const result = await request(app)
      .post(`/api/notifications/${fanANotificationId}/read`)
      .set('Authorization', 'Bearer fan-b');
    expect(result.status).toBe(404);

    const read = await request(app)
      .post(`/api/notifications/${fanANotificationId}/read`)
      .set('Authorization', 'Bearer fan-a');
    expect(read.status).toBe(200);
    expect(read.body.notification.read_at).toBeTruthy();

    const unread = await request(app)
      .get('/api/notifications?unread=true')
      .set('Authorization', 'Bearer fan-a');
    expect(unread.body).toEqual({ notifications: [], unread: 0 });

    const all = await request(app)
      .get('/api/notifications?limit=1')
      .set('Authorization', 'Bearer fan-a');
    expect(all.body.notifications).toHaveLength(1);
    expect(all.body.unread).toBe(0);

    const readAll = await request(app)
      .post('/api/notifications/read-all')
      .set('Authorization', 'Bearer fan-b');
    expect(readAll.status).toBe(200);
    expect(readAll.body).toEqual({ updated: 1 });
    const fanBAfter = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer fan-b');
    expect(fanBAfter.body.unread).toBe(0);
    expect(fanBAfter.body.notifications[0].read_at).toBeTruthy();

    const missing = await request(app)
      .post('/api/notifications/not-a-real-id/read')
      .set('Authorization', 'Bearer fan-a');
    expect(missing.status).toBe(404);
  });

  it('follows external matches and notifies on live latest-ball and completed events', async () => {
    const externalId = await insertExternalMatch(testDb.db, {
      provider_match_id: 'notif-ext-live',
      status: 'live',
    });

    const follow = await request(app)
      .post('/api/notifications/follows')
      .set('Authorization', 'Bearer fan-a')
      .send({ match_id: externalId, source: 'external' });
    expect(follow.status).toBe(201);
    expect(follow.body.follow).toMatchObject({ match_id: externalId, source: 'external' });

    const missingExternal = await request(app)
      .post('/api/notifications/follows')
      .set('Authorization', 'Bearer fan-a')
      .send({ match_id: randomUUID(), source: 'external' });
    expect(missingExternal.status).toBe(404);

    await request(app)
      .put('/api/notifications/preferences')
      .set('Authorization', 'Bearer fan-a')
      .send({ match_start: false });
    await notificationsService.handlePublishedEvent(externalId, {
      type: 'external_match',
      matchId: externalId,
      name: 'India vs Australia',
      status: 'live',
      innings: 2,
      score: [{ team: 'Australia', inning: 'Australia Innings', runs: 120, wickets: 4, overs: '14' }],
      latest_ball: {
        id: 'ext-ball-1',
        runs: 6,
        wickets: 0,
        over: '14.1',
        batter: 'G Maxwell',
        bowler: 'J Bumrah',
        commentary: 'SIX!',
      },
    });
    expect(publishUser).toHaveBeenCalledTimes(1);
    const list = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer fan-a');
    expect(list.body.notifications).toHaveLength(1);
    expect(list.body.notifications[0]).toMatchObject({
      match_id: externalId,
      source: 'external',
      event_type: 'boundary',
      title: 'Six!',
      body: 'SIX!',
    });

    // Simulated match followers are not affected by external match events.
    const fanBList = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer fan-b');
    expect(fanBList.body.notifications).toEqual([]);

    await notificationsService.handlePublishedEvent(externalId, {
      type: 'external_match',
      matchId: externalId,
      name: 'India vs Australia',
      status: 'completed',
      provider_status: 'India won by 12 runs',
      score: [{ team: 'Australia', inning: 'Australia Innings', runs: 168, wickets: 9, overs: '20' }],
    });
    expect(publishUser).toHaveBeenCalledTimes(2);
    const completedList = await request(app)
      .get('/api/notifications')
      .set('Authorization', 'Bearer fan-a');
    expect(completedList.body.notifications.map((item) => item.event_type)).toEqual([
      'result',
      'boundary',
    ]);
    expect(completedList.body.notifications[0]).toMatchObject({
      title: 'India vs Australia completed',
      body: 'India won by 12 runs',
    });
  });
});
