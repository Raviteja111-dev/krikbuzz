import { randomUUID } from 'node:crypto';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '../helpers/pglite.js';
import { runMigrations } from '../../server/src/db/migrate.js';
import { runSeed } from '../../server/src/db/seed.js';
import { createProfilesRepository } from '../../server/src/repositories/profiles.repository.js';
import { createAuthService } from '../../server/src/services/auth.service.js';
import { seedAdmin } from '../../server/src/services/adminSeed.service.js';
import { createAuthMiddleware } from '../../server/src/middleware/auth.js';

const silentLogger = {
  debug() {},
  info() {},
  warn() {},
  error() {},
};

function createFakeSupabase(db) {
  const usersById = new Map();
  const idByEmail = new Map();
  const tokens = new Map();

  const adminClient = {
    auth: {
      admin: {
        async createUser({ email, password, email_confirm, user_metadata }) {
          if (idByEmail.has(email)) {
            return {
              data: { user: null },
              error: {
                code: 'email_exists',
                status: 422,
                message: 'A user with this email address has already been registered',
              },
            };
          }

          const id = randomUUID();
          await db.query('insert into auth.users (id) values ($1)', [id]);
          const user = { id, email, user_metadata: user_metadata ?? {} };
          usersById.set(id, { ...user, password, email_confirm });
          idByEmail.set(email, id);
          return { data: { user }, error: null };
        },

        async listUsers({ page = 1, perPage = 1000 } = {}) {
          const all = [...usersById.values()].map(({ password, email_confirm, ...user }) => user);
          const start = (page - 1) * perPage;
          return { data: { users: all.slice(start, start + perPage) }, error: null };
        },

        async deleteUser(id) {
          const record = usersById.get(id);
          if (!record) return { data: {}, error: null };
          usersById.delete(id);
          idByEmail.delete(record.email);
          for (const [token, tokenUserId] of tokens) {
            if (tokenUserId === id) tokens.delete(token);
          }
          await db.query('delete from auth.users where id = $1', [id]);
          return { data: {}, error: null };
        },
      },

      async getUser(token) {
        const id = tokens.get(token);
        if (!id || !usersById.has(id)) {
          return {
            data: { user: null },
            error: { code: 'bad_jwt', status: 401, message: 'invalid JWT' },
          };
        }
        const { password, email_confirm, ...user } = usersById.get(id);
        return { data: { user }, error: null };
      },
    },
  };

  const authClient = {
    auth: {
      async signInWithPassword({ email, password }) {
        const id = idByEmail.get(email);
        const record = id ? usersById.get(id) : null;
        if (!record || record.password !== password) {
          return {
            data: { session: null, user: null },
            error: {
              code: 'invalid_credentials',
              status: 400,
              message: 'Invalid login credentials',
            },
          };
        }
        const token = `token-${id}`;
        tokens.set(token, id);
        return {
          data: {
            session: { access_token: token },
            user: {
              id,
              email: record.email,
              user_metadata: record.user_metadata,
            },
          },
          error: null,
        };
      },
    },
  };

  return { adminClient, authClient, usersById, idByEmail, tokens };
}

describe('PostgreSQL schema, migrations and seed (PGlite)', () => {
  let testDb;
  let repo;
  let fake;
  let authService;

  async function addAuthUser(id) {
    await testDb.db.query('insert into auth.users (id) values ($1)', [id]);
  }

  beforeAll(async () => {
    testDb = await createTestDatabase();
    await runMigrations({ pool: testDb.pool, logger: silentLogger });
    await runSeed({ pool: testDb.pool, logger: silentLogger });

    repo = createProfilesRepository(testDb.pool);
    fake = createFakeSupabase(testDb.db);
    authService = createAuthService({
      profilesRepo: repo,
      adminClient: fake.adminClient,
      authClient: fake.authClient,
      logger: silentLogger,
    });
  }, 120000);

  afterAll(async () => {
    await testDb?.close();
  });

  it('creates all Phase 2 tables', async () => {
    const result = await testDb.db.query(
      "select table_name from information_schema.tables where table_schema = 'public'",
    );
    const names = result.rows.map((row) => row.table_name);

    expect(names).toEqual(
      expect.arrayContaining([
        'schema_migrations',
        'profiles',
        'matches',
        'match_games',
        'innings',
        'balls',
        'predictions',
        'chat_messages',
        'innings_summaries',
      ]),
    );
  });

  it('is idempotent across repeated migrations and seed runs', async () => {
    expect(await runMigrations({ pool: testDb.pool, logger: silentLogger })).toEqual([]);

    await runSeed({ pool: testDb.pool, logger: silentLogger });
    await runSeed({ pool: testDb.pool, logger: silentLogger });

    const matches = await testDb.db.query("select * from matches where id = 'demo'");
    const games = await testDb.db.query("select * from match_games where match_id = 'demo'");
    const innings = await testDb.db.query("select * from innings where match_id = 'demo'");

    expect(matches.rows).toHaveLength(1);
    expect(games.rows).toHaveLength(1);
    expect(innings.rows).toHaveLength(1);

    const match = matches.rows[0];
    const squad = (value) => (typeof value === 'string' ? JSON.parse(value) : value);

    expect(match).toMatchObject({
      id: 'demo',
      team1: 'Mumbai Strikers',
      team2: 'Chennai Chargers',
      current_game_no: 1,
      current_status: 'live',
      last_seq: 0,
    });
    expect(squad(match.team1_squad)).toHaveLength(11);
    expect(squad(match.team2_squad)).toHaveLength(11);
    expect(games.rows[0]).toMatchObject({ game_no: 1, status: 'in_progress' });
    expect(innings.rows[0]).toMatchObject({
      game_no: 1,
      innings_number: 1,
      batting_team: 'Mumbai Strikers',
      bowling_team: 'Chennai Chargers',
      runs: 0,
      wickets: 0,
      legal_balls: 0,
      status: 'in_progress',
    });
  });

  it('enforces key role, uniqueness, score and lifecycle constraints', async () => {
    const id = randomUUID();
    await addAuthUser(id);

    await expect(
      testDb.db.query(
        'insert into profiles (id, name, email, role) values ($1, $2, $3, $4)',
        [id, 'Bad Role', `bad-${id}@example.com`, 'superadmin'],
      ),
    ).rejects.toThrow();

    const otherId = randomUUID();
    await addAuthUser(otherId);
    await testDb.db.query(
      "insert into profiles (id, name, email, role) values ($1, 'Fan One', $2, 'fan')",
      [id, `dup-${id}@example.com`],
    );
    await expect(
      testDb.db.query(
        "insert into profiles (id, name, email, role) values ($1, 'Fan Two', $2, 'fan')",
        [otherId, `dup-${id}@example.com`],
      ),
    ).rejects.toThrow();

    await expect(
      testDb.db.query(
        "insert into match_games (match_id, game_no, status) values ('demo', 2, 'in_progress')",
      ),
    ).rejects.toThrow();

    await expect(
      testDb.db.query(
        "insert into balls (match_id, game_no, innings, seq, over_number, ball_number, batter, bowler, extra_type) values ('demo', 1, 1, 99, 1, 1, 'A', 'B', 'six')",
      ),
    ).rejects.toThrow();

    await testDb.db.query(
      `insert into balls (match_id, game_no, innings, seq, over_number, ball_number, batter, bowler, batter_runs, extra_runs, total_runs)
       values ('demo', 1, 1, 1, 1, 1, 'Rohan Mehta', 'Ravi Deshmukh', 4, 0, 4)`,
    );
    await expect(
      testDb.db.query(
        `insert into balls (match_id, game_no, innings, seq, over_number, ball_number, batter, bowler, batter_runs, extra_runs, total_runs)
         values ('demo', 1, 1, 1, 1, 2, 'Rohan Mehta', 'Ravi Deshmukh', 1, 0, 1)`,
      ),
    ).rejects.toThrow();
    await expect(
      testDb.db.query(
        `insert into balls (match_id, game_no, innings, seq, over_number, ball_number, batter, bowler, batter_runs, extra_runs, total_runs)
         values ('demo', 1, 1, 2, 1, 2, 'Rohan Mehta', 'Ravi Deshmukh', 4, 0, 5)`,
      ),
    ).rejects.toThrow();
  });

  it('implements the profiles repository with role and name safeguards', async () => {
    const fanId = randomUUID();
    await addAuthUser(fanId);
    const fan = await repo.ensureFanProfile({
      id: fanId,
      name: 'Asha Fan',
      email: 'repo.fan@example.com',
    });

    expect(fan).toMatchObject({
      id: fanId,
      name: 'Asha Fan',
      email: 'repo.fan@example.com',
      role: 'fan',
    });
    expect(await repo.findById(fanId)).toMatchObject({ role: 'fan' });
    expect(await repo.findByEmail('repo.fan@example.com')).toMatchObject({ id: fanId });

    const repeated = await repo.ensureFanProfile({
      id: fanId,
      name: 'Changed Name',
      email: 'repo.fan@example.com',
    });
    expect(repeated.name).toBe('Asha Fan');

    const adminId = randomUUID();
    await addAuthUser(adminId);
    const admin = await repo.upsertAdminProfile({
      id: adminId,
      name: 'Repo Admin',
      email: 'repo.admin@example.com',
    });
    expect(admin).toMatchObject({ role: 'admin', name: 'Repo Admin' });

    const updated = await repo.upsertAdminProfile({
      id: adminId,
      name: 'Replacement Name',
      email: 'repo.admin@example.com',
    });
    expect(updated).toMatchObject({ role: 'admin', name: 'Repo Admin' });

    const notDowngraded = await repo.ensureFanProfile({
      id: adminId,
      name: 'Attempted Downgrade',
      email: 'repo.admin@example.com',
    });
    expect(notDowngraded.role).toBe('admin');

    expect(await repo.findById('00000000-0000-4000-8000-000000000000')).toBeNull();
  });

  it('cascades profile data when a predicted or chatting user is deleted', async () => {
    const userId = randomUUID();
    await addAuthUser(userId);
    await repo.ensureFanProfile({
      id: userId,
      name: 'Bettor Fan',
      email: 'bettor@example.com',
    });

    await testDb.db.query(
      `insert into predictions (user_id, match_id, game_no, innings, over, bucket)
       values ($1, 'demo', 1, 1, 1, '0-5')`,
      [userId],
    );
    await expect(
      testDb.db.query(
        `insert into predictions (user_id, match_id, game_no, innings, over, bucket)
         values ($1, 'demo', 1, 1, 1, '6-10')`,
        [userId],
      ),
    ).rejects.toThrow();
    await expect(
      testDb.db.query(
        `insert into predictions (user_id, match_id, game_no, innings, over, bucket)
         values ($1, 'demo', 1, 1, 2, '11+')`,
        [userId],
      ),
    ).resolves.toBeDefined();

    await expect(
      testDb.db.query(
        "insert into chat_messages (user_id, match_id, text) values ($1, 'demo', '')",
        [userId],
      ),
    ).rejects.toThrow();
    await testDb.db.query(
      "insert into chat_messages (user_id, match_id, text) values ($1, 'demo', 'Great shot!')",
      [userId],
    );

    await testDb.db.query('delete from auth.users where id = $1', [userId]);

    const profiles = await testDb.db.query('select id from profiles where id = $1', [userId]);
    const predictions = await testDb.db.query(
      'select id from predictions where user_id = $1',
      [userId],
    );
    const messages = await testDb.db.query(
      'select id from chat_messages where user_id = $1',
      [userId],
    );

    expect(profiles.rows).toHaveLength(0);
    expect(predictions.rows).toHaveLength(0);
    expect(messages.rows).toHaveLength(0);
  });

  it('signs up public users as fans even when the request claims admin', async () => {
    const before = fake.usersById.size;

    const result = await authService.signup({
      name: 'DB Fan',
      email: 'Fan.DB@Example.com',
      password: 'fanpassword',
      role: 'admin',
    });

    expect(result.token).toMatch(/^token-/);
    expect(result.user).toMatchObject({
      name: 'DB Fan',
      email: 'fan.db@example.com',
      role: 'fan',
    });

    const profile = await testDb.db.query('select role, email from profiles where id = $1', [
      result.user.id,
    ]);
    expect(profile.rows[0]).toEqual({ role: 'fan', email: 'fan.db@example.com' });

    await expect(
      authService.signup({
        name: 'DB Fan Again',
        email: 'fan.db@example.com',
        password: 'fanpassword',
      }),
    ).rejects.toMatchObject({ name: 'AuthError', status: 409 });
    expect(fake.usersById.size).toBe(before + 1);

    const login = await authService.login({
      email: 'fan.db@example.com',
      password: 'fanpassword',
    });
    expect(login.user).toMatchObject({ id: result.user.id, role: 'fan' });

    const verified = await authService.getUserFromToken(login.token);
    expect(verified).toMatchObject({ id: result.user.id, role: 'fan' });
  });

  it('seeds an idempotent admin account and exposes its trusted role', async () => {
    const args = {
      adminClient: fake.adminClient,
      profilesRepo: repo,
      adminEmail: 'Ops.Admin@Example.com',
      adminPassword: 'admin-pass-123',
      adminName: 'Ops Admin',
      logger: silentLogger,
    };

    const first = await seedAdmin(args);
    expect(first).toMatchObject({
      email: 'ops.admin@example.com',
      role: 'admin',
      created: true,
    });

    const second = await seedAdmin({ ...args, adminName: 'Different Name' });
    expect(second).toMatchObject({
      id: first.id,
      email: 'ops.admin@example.com',
      role: 'admin',
      created: false,
    });

    const profiles = await testDb.db.query(
      "select role, name from profiles where email = 'ops.admin@example.com'",
    );
    expect(profiles.rows).toEqual([{ role: 'admin', name: 'Ops Admin' }]);

    const adminLogin = await authService.login({
      email: 'ops.admin@example.com',
      password: 'admin-pass-123',
    });
    expect(adminLogin.user).toMatchObject({ id: first.id, role: 'admin' });

    const verified = await authService.getUserFromToken(adminLogin.token);
    expect(verified.role).toBe('admin');
  });

  it('enforces fan/admin roles from the database on protected routes', async () => {
    const fanLogin = await authService.login({
      email: 'fan.db@example.com',
      password: 'fanpassword',
    });
    const adminLogin = await authService.login({
      email: 'ops.admin@example.com',
      password: 'admin-pass-123',
    });

    const app = express();
    const middleware = createAuthMiddleware({ authService, logger: silentLogger });
    app.get('/fan', middleware.authenticate, middleware.requireFan, (req, res) => {
      res.json({ user: req.user });
    });
    app.get('/admin', middleware.authenticate, middleware.requireAdmin, (req, res) => {
      res.json({ user: req.user });
    });

    const adminOnAdmin = await request(app)
      .get('/admin')
      .set('Authorization', `Bearer ${adminLogin.token}`);
    expect(adminOnAdmin.status).toBe(200);
    expect(adminOnAdmin.body.user.role).toBe('admin');

    const fanOnAdmin = await request(app)
      .get('/admin')
      .set('Authorization', `Bearer ${fanLogin.token}`);
    expect(fanOnAdmin.status).toBe(403);
    expect(fanOnAdmin.body).toEqual({ error: 'Admin access required' });

    const fanOnFan = await request(app)
      .get('/fan')
      .set('Authorization', `Bearer ${fanLogin.token}`);
    const adminOnFan = await request(app)
      .get('/fan')
      .set('Authorization', `Bearer ${adminLogin.token}`);
    expect(fanOnFan.status).toBe(200);
    expect(adminOnFan.status).toBe(200);

    const noToken = await request(app).get('/admin');
    expect(noToken.status).toBe(401);

    await testDb.db.query("update profiles set role = 'admin' where id = $1", [fanLogin.user.id]);
    const promoted = await authService.getUserFromToken(fanLogin.token);
    expect(promoted.role).toBe('admin');
    await testDb.db.query("update profiles set role = 'fan' where id = $1", [fanLogin.user.id]);
  });

  it('rejects tokens for auth users without a trusted profile', async () => {
    const orphanId = randomUUID();
    await addAuthUser(orphanId);
    fake.usersById.set(orphanId, {
      id: orphanId,
      email: 'orphan@example.com',
      password: 'orphanpassword',
      user_metadata: {},
    });
    fake.tokens.set('orphan-token', orphanId);

    await expect(authService.getUserFromToken('orphan-token')).rejects.toMatchObject({
      name: 'AuthError',
      status: 403,
    });
  });
});
