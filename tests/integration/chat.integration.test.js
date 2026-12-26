import { randomUUID } from 'node:crypto';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { runSeed } from '../../server/src/db/seed.js';
import { createChatService } from '../../server/src/services/chat.service.js';
import { createApp } from '../../server/src/app.js';
import { parseEnv } from '../../server/src/config/env.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };
const missingStaticDir = path.resolve('tests', '.missing-static-dir');
const testConfig = parseEnv({ NODE_ENV: 'test' });

async function setupDatabase() {
  const testDb = await createTestDatabase();
  await runMigrations({ pool: testDb.pool, logger: silentLogger });
  await runSeed({ pool: testDb.pool, logger: silentLogger });
  return testDb;
}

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

describe('fan chat with fail-closed moderation (PGlite)', () => {
  let testDb;

  beforeEach(async () => {
    testDb = await setupDatabase();
  }, 120000);

  afterEach(async () => {
    await testDb?.close();
    testDb = null;
  });

  function setupApp() {
    const fanA = addUser(testDb.db, 'Asha');
    const fanB = addUser(testDb.db, 'Bhav');
    const admin = addUser(testDb.db, 'Admin', 'admin');
    return Promise.all([fanA, fanB, admin]).then(([a, b, adminUser]) => {
      const moderationService = { moderateChatText: vi.fn(async () => ({ allowed: true })) };
      const publish = vi.fn();
      const chatService = createChatService({
        pool: testDb.pool,
        moderationService,
        publish,
      });
      const authService = createFakeAuth({
        'fan-a': a,
        'fan-b': b,
        admin: adminUser,
      });
      const app = createApp({
        config: testConfig,
        logger: silentLogger,
        staticDir: missingStaticDir,
        authService,
        chatService,
      });
      return { app, moderationService, publish, fanA: a, fanB: b, admin: adminUser };
    });
  }

  it('validates, moderates, persists then broadcasts approved chat and loads history', async () => {
    const { app, moderationService, publish, fanA } = await setupApp();

    expect((await request(app).get('/api/matches/missing/chat')).status).toBe(404);
    expect((await request(app).get('/api/matches/demo/chat?limit=0')).status).toBe(400);
    expect((await request(app).get('/api/matches/demo/chat?limit=abc')).status).toBe(400);

    expect(
      (await request(app).post('/api/matches/demo/chat').send({ text: 'Hello' })).status,
    ).toBe(401);
    for (const body of [{}, { text: '   ' }, { text: 'x'.repeat(501) }, { text: 42 }]) {
      const response = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', 'Bearer fan-a')
        .send(body);
      expect(response.status).toBe(400);
    }
    expect(moderationService.moderateChatText).not.toHaveBeenCalled();

    const unknownMatch = await request(app)
      .post('/api/matches/missing/chat')
      .set('Authorization', 'Bearer fan-a')
      .send({ text: 'Hello there' });
    expect(unknownMatch.status).toBe(404);
    expect(moderationService.moderateChatText).not.toHaveBeenCalled();

    moderationService.moderateChatText.mockResolvedValueOnce({ allowed: false });
    const blocked = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', 'Bearer fan-a')
      .send({ text: '  bad message  ' });
    expect(blocked.status).toBe(422);
    expect(blocked.body).toEqual({ error: 'Message rejected by moderation' });
    expect(moderationService.moderateChatText).toHaveBeenCalledWith('bad message');
    const blockedRows = await testDb.db.query('select * from chat_messages');
    expect(blockedRows.rows).toHaveLength(0);
    expect(publish).not.toHaveBeenCalled();

    const approved = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', 'Bearer fan-a')
      .send({ text: '  What a fantastic shot!  ' });
    expect(approved.status).toBe(201);
    expect(approved.body.message).toMatchObject({
      user_id: fanA.id,
      user: fanA.name,
      text: 'What a fantastic shot!',
    });
    expect(approved.body.message.id).toBeTruthy();
    expect(approved.body.message.created_at).toBeTruthy();

    const rows = await testDb.db.query('select * from chat_messages');
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({
      id: approved.body.message.id,
      user_id: fanA.id,
      match_id: 'demo',
      text: 'What a fantastic shot!',
      moderation_status: 'approved',
    });
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith('demo', {
      type: 'chat',
      message: approved.body.message,
    });

    const second = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', 'Bearer fan-a')
      .send({ text: '<script>alert(1)</script>' });
    expect(second.status).toBe(201);

    const history = await request(app).get('/api/matches/demo/chat');
    expect(history.status).toBe(200);
    expect(history.headers['cache-control']).toBe('no-store');
    expect(history.body.messages.map((message) => message.text)).toEqual([
      'What a fantastic shot!',
      '<script>alert(1)</script>',
    ]);

    const limited = await request(app).get('/api/matches/demo/chat?limit=1');
    expect(limited.body.messages.map((message) => message.text)).toEqual([
      '<script>alert(1)</script>',
    ]);
    expect(limited.body.messages[0]).toEqual(second.body.message);
  });

  it('allows 5 messages per user in 10 seconds and rejects the 6th with 429', async () => {
    const { app, publish, fanA, fanB } = await setupApp();

    for (let index = 0; index < 5; index += 1) {
      const response = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', 'Bearer fan-a')
        .send({ text: `Message ${index + 1}` });
      expect(response.status).toBe(201);
    }

    const sixth = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', 'Bearer fan-a')
      .send({ text: 'Message 6' });
    expect(sixth.status).toBe(429);
    expect(sixth.headers['retry-after']).toBeTruthy();
    expect(sixth.body.error).toMatch(/too many chat messages/i);
    expect(publish).toHaveBeenCalledTimes(5);

    const otherFan = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', 'Bearer fan-b')
      .send({ text: 'My first message' });
    expect(otherFan.status).toBe(201);

    const rows = await testDb.db.query('select user_id, text from chat_messages order by created_at');
    expect(rows.rows).toHaveLength(6);
    expect(rows.rows.some((row) => row.user_id === fanA.id && row.text === 'Message 6')).toBe(false);
    expect(rows.rows.filter((row) => row.user_id === fanB.id)).toHaveLength(1);
  });

  it('fails closed with 503 on moderation outage and never stores or broadcasts', async () => {
    const { app, moderationService, publish } = await setupApp();

    moderationService.moderateChatText.mockRejectedValueOnce(new Error('provider down'));
    const outage = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', 'Bearer fan-a')
      .send({ text: 'Hello' });
    expect(outage.status).toBe(503);
    expect(outage.body).toEqual({ error: 'Chat moderation is temporarily unavailable' });
    expect(publish).not.toHaveBeenCalled();
    expect((await testDb.db.query('select * from chat_messages')).rows).toHaveLength(0);

    const recovered = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', 'Bearer fan-a')
      .send({ text: 'Hello again' });
    expect(recovered.status).toBe(201);
    expect(publish).toHaveBeenCalledTimes(1);
  });
});
