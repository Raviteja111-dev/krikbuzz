import { describe, expect, it, vi } from 'vitest';
import {
  AdminSeedError,
  findAuthUserByEmail,
  parseAdminSeedConfig,
  seedAdmin,
} from '../../server/src/services/adminSeed.service.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };

function createRepo() {
  return {
    upsertAdminProfile: vi.fn(async ({ id, name, email }) => ({
      id,
      name,
      email,
      role: 'admin',
    })),
  };
}

function createAdminClient({ listUsers, createUser } = {}) {
  return {
    auth: {
      admin: {
        listUsers: vi.fn(listUsers ?? (async () => ({ data: { users: [] }, error: null }))),
        createUser: vi.fn(
          createUser ??
            (async ({ email, user_metadata }) => ({
              data: { user: { id: 'admin-1', email, user_metadata } },
              error: null,
            })),
        ),
      },
    },
  };
}

describe('parseAdminSeedConfig', () => {
  it('requires ADMIN_EMAIL and ADMIN_PASSWORD', () => {
    expect(() => parseAdminSeedConfig({})).toThrow(/ADMIN_EMAIL/);
    expect(() => parseAdminSeedConfig({ email: 'admin@example.com' })).toThrow(/ADMIN_PASSWORD/);
    expect(() => parseAdminSeedConfig({ email: '', password: '' })).toThrow(/ADMIN_EMAIL|ADMIN_PASSWORD/);
  });

  it('validates email format and password length', () => {
    expect(() =>
      parseAdminSeedConfig({ email: 'not-an-email', password: 'adminpassword' }),
    ).toThrow(/valid email/);
    expect(() =>
      parseAdminSeedConfig({ email: 'admin@example.com', password: 'short' }),
    ).toThrow(/at least 6/);
    expect(() =>
      parseAdminSeedConfig({ email: 'admin@example.com', password: 'x'.repeat(73) }),
    ).toThrow(/at most 72/);
  });

  it('normalizes the email and applies the default display name', () => {
    const parsed = parseAdminSeedConfig({
      email: '  Admin@Example.com ',
      password: 'adminpassword',
    });

    expect(parsed).toEqual({
      email: 'admin@example.com',
      password: 'adminpassword',
      name: 'Krikbuzz Admin',
    });
  });
});

describe('seedAdmin', () => {
  it('creates a missing auth user and an admin profile without returning secrets', async () => {
    const logger = { ...silentLogger, info: vi.fn() };
    const adminClient = createAdminClient();
    const repo = createRepo();

    const result = await seedAdmin({
      adminClient,
      profilesRepo: repo,
      adminEmail: 'Admin@Example.com',
      adminPassword: 'super-secret-password',
      adminName: 'Site Admin',
      logger,
    });

    expect(adminClient.auth.admin.createUser).toHaveBeenCalledWith({
      email: 'admin@example.com',
      password: 'super-secret-password',
      email_confirm: true,
      user_metadata: { name: 'Site Admin' },
    });
    expect(repo.upsertAdminProfile).toHaveBeenCalledWith({
      id: 'admin-1',
      name: 'Site Admin',
      email: 'admin@example.com',
    });
    expect(result).toEqual({
      id: 'admin-1',
      email: 'admin@example.com',
      role: 'admin',
      created: true,
    });
    expect(JSON.stringify(result)).not.toContain('super-secret-password');
    expect(JSON.stringify(logger.info.mock.calls)).not.toContain('super-secret-password');
    expect(logger.info).toHaveBeenCalledWith('Admin account seeded', {
      userId: 'admin-1',
      email: 'admin@example.com',
      role: 'admin',
      created: true,
    });
  });

  it('is idempotent: reuses an existing user and never calls createUser again', async () => {
    const adminClient = createAdminClient({
      listUsers: async () => ({
        data: { users: [{ id: 'existing-admin', email: 'Admin@Example.com' }] },
        error: null,
      }),
    });
    const repo = createRepo();

    const first = await seedAdmin({
      adminClient,
      profilesRepo: repo,
      adminEmail: 'admin@example.com',
      adminPassword: 'super-secret-password',
      logger: silentLogger,
    });
    const second = await seedAdmin({
      adminClient,
      profilesRepo: repo,
      adminEmail: 'admin@example.com',
      adminPassword: 'super-secret-password',
      logger: silentLogger,
    });

    expect(first.created).toBe(false);
    expect(second.created).toBe(false);
    expect(adminClient.auth.admin.createUser).not.toHaveBeenCalled();
    expect(repo.upsertAdminProfile).toHaveBeenCalledTimes(2);
    expect(repo.upsertAdminProfile).toHaveBeenLastCalledWith({
      id: 'existing-admin',
      name: 'Krikbuzz Admin',
      email: 'admin@example.com',
    });
  });

  it('recovers from an email_exists race by locating the user and still assigning admin', async () => {
    const adminClient = createAdminClient({
      listUsers: vi
        .fn()
        .mockResolvedValueOnce({ data: { users: [] }, error: null })
        .mockResolvedValueOnce({
          data: { users: [{ id: 'raced-admin', email: 'admin@example.com' }] },
          error: null,
        }),
      createUser: async () => ({
        data: { user: null },
        error: { code: 'email_exists', message: 'already registered' },
      }),
    });
    const repo = createRepo();

    const result = await seedAdmin({
      adminClient,
      profilesRepo: repo,
      adminEmail: 'admin@example.com',
      adminPassword: 'super-secret-password',
      logger: silentLogger,
    });

    expect(result).toMatchObject({ id: 'raced-admin', role: 'admin', created: false });
    expect(adminClient.auth.admin.listUsers).toHaveBeenCalledTimes(2);
    expect(repo.upsertAdminProfile).toHaveBeenCalledWith({
      id: 'raced-admin',
      name: 'Krikbuzz Admin',
      email: 'admin@example.com',
    });
  });

  it('fails clearly when createUser fails without an existing account', async () => {
    const adminClient = createAdminClient({
      createUser: async () => ({
        data: { user: null },
        error: { message: 'provider exploded' },
      }),
    });

    await expect(
      seedAdmin({
        adminClient,
        profilesRepo: createRepo(),
        adminEmail: 'admin@example.com',
        adminPassword: 'super-secret-password',
        logger: silentLogger,
      }),
    ).rejects.toThrow(/Could not create the admin auth user/);
  });

  it('fails when the profile cannot be saved or the role is not admin', async () => {
    const failingRepo = {
      upsertAdminProfile: vi.fn(async () => {
        throw new Error('database unavailable');
      }),
    };
    const wrongRoleRepo = {
      upsertAdminProfile: vi.fn(async ({ id, name, email }) => ({
        id,
        name,
        email,
        role: 'fan',
      })),
    };
    const baseArgs = {
      adminEmail: 'admin@example.com',
      adminPassword: 'super-secret-password',
      logger: silentLogger,
    };

    await expect(
      seedAdmin({ ...baseArgs, adminClient: createAdminClient(), profilesRepo: failingRepo }),
    ).rejects.toBeInstanceOf(AdminSeedError);
    await expect(
      seedAdmin({ ...baseArgs, adminClient: createAdminClient(), profilesRepo: wrongRoleRepo }),
    ).rejects.toThrow(/not assigned the admin role/);
  });

  it('validates seed configuration before calling Supabase', async () => {
    const adminClient = createAdminClient();

    await expect(
      seedAdmin({
        adminClient,
        profilesRepo: createRepo(),
        adminEmail: 'admin@example.com',
        adminPassword: '',
        logger: silentLogger,
      }),
    ).rejects.toBeInstanceOf(AdminSeedError);
    expect(adminClient.auth.admin.listUsers).not.toHaveBeenCalled();
  });
});

describe('findAuthUserByEmail', () => {
  it('paginates until it finds a matching user', async () => {
    const firstPage = Array.from({ length: 1000 }, (_, index) => ({
      id: `user-${index}`,
      email: `user-${index}@example.com`,
    }));
    const listUsers = vi
      .fn()
      .mockResolvedValueOnce({ data: { users: firstPage }, error: null })
      .mockResolvedValueOnce({
        data: { users: [{ id: 'target', email: 'Target@Example.com' }] },
        error: null,
      });

    const user = await findAuthUserByEmail({ auth: { admin: { listUsers } } }, 'target@example.com');

    expect(user).toEqual({ id: 'target', email: 'Target@Example.com' });
    expect(listUsers).toHaveBeenNthCalledWith(1, { page: 1, perPage: 1000 });
    expect(listUsers).toHaveBeenNthCalledWith(2, { page: 2, perPage: 1000 });
  });

  it('returns null when the final short page has no match', async () => {
    const listUsers = vi.fn(async () => ({
      data: { users: [{ id: 'someone', email: 'someone@example.com' }] },
      error: null,
    }));

    await expect(
      findAuthUserByEmail({ auth: { admin: { listUsers } } }, 'missing@example.com'),
    ).resolves.toBeNull();
    expect(listUsers).toHaveBeenCalledTimes(1);
  });

  it('wraps listUsers failures in an AdminSeedError', async () => {
    const listUsers = vi.fn(async () => ({
      data: { users: null },
      error: { message: 'service unavailable' },
    }));

    await expect(
      findAuthUserByEmail({ auth: { admin: { listUsers } } }, 'admin@example.com'),
    ).rejects.toThrow(/Could not list Supabase Auth users/);
  });
});
