import { describe, expect, it, vi } from 'vitest';
import {
  AuthError,
  createAuthService,
  createUnavailableAuthService,
  sanitizeDisplayName,
} from '../../server/src/services/auth.service.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };

function makeHarness({
  createUser,
  signIn,
  getUser,
  ensureFanProfile,
  findById,
  deleteUser,
  logger = silentLogger,
} = {}) {
  const repo = {
    findById: vi.fn(findById ?? (async () => null)),
    findByEmail: vi.fn(),
    ensureFanProfile: vi.fn(
      ensureFanProfile ?? (async ({ id, name, email }) => ({ id, name, email, role: 'fan' })),
    ),
    upsertAdminProfile: vi.fn(),
  };

  const adminClient = {
    auth: {
      admin: {
        createUser: vi.fn(
          createUser ??
            (async ({ email, user_metadata }) => ({
              data: { user: { id: 'user-1', email, user_metadata } },
              error: null,
            })),
        ),
        deleteUser: vi.fn(deleteUser ?? (async () => ({ data: {}, error: null }))),
      },
      getUser: vi.fn(
        getUser ??
          (async () => ({
            data: { user: null },
            error: { code: 'bad_jwt', status: 401, message: 'invalid JWT' },
          })),
      ),
    },
  };

  const authClient = {
    auth: {
      signInWithPassword: vi.fn(
        signIn ??
          (async () => ({
            data: {
              session: { access_token: 'token-1' },
              user: {
                id: 'user-1',
                email: 'fan@example.com',
                user_metadata: { name: 'Cricket Fan' },
              },
            },
            error: null,
          })),
      ),
    },
  };

  const service = createAuthService({
    profilesRepo: repo,
    adminClient,
    authClient,
    logger,
  });

  return { service, repo, adminClient, authClient, logger };
}

describe('signup', () => {
  it('creates a fan account, ignores role input and returns the access token', async () => {
    const { service, repo, adminClient, authClient } = makeHarness();

    const result = await service.signup({
      name: '  Cricket Fan  ',
      email: '  Fan@Example.com ',
      password: 'securepassword',
      role: 'admin',
    });

    expect(adminClient.auth.admin.createUser).toHaveBeenCalledWith({
      email: 'fan@example.com',
      password: 'securepassword',
      email_confirm: true,
      user_metadata: { name: 'Cricket Fan' },
    });
    expect(repo.ensureFanProfile).toHaveBeenCalledWith({
      id: 'user-1',
      name: 'Cricket Fan',
      email: 'fan@example.com',
    });
    expect(authClient.auth.signInWithPassword).toHaveBeenCalledWith({
      email: 'fan@example.com',
      password: 'securepassword',
    });
    expect(result).toEqual({
      token: 'token-1',
      user: {
        id: 'user-1',
        name: 'Cricket Fan',
        email: 'fan@example.com',
        role: 'fan',
      },
    });
  });

  it.each([
    ['missing name', { email: 'fan@example.com', password: 'securepassword' }, /Name/],
    ['short name', { name: 'A', email: 'fan@example.com', password: 'securepassword' }, /Name/],
    ['missing email', { name: 'Cricket Fan', password: 'securepassword' }, /Email/],
    ['invalid email', { name: 'Cricket Fan', email: 'not-an-email', password: 'securepassword' }, /valid email/],
    ['short password', { name: 'Cricket Fan', email: 'fan@example.com', password: 'short' }, /at least 8/],
    ['long password', { name: 'Cricket Fan', email: 'fan@example.com', password: 'x'.repeat(73) }, /at most 72/],
  ])('rejects %s with a 400 validation error before calling Supabase', async (_label, input, pattern) => {
    const { service, adminClient } = makeHarness();

    const error = await service.signup(input).catch((caught) => caught);

    expect(error).toBeInstanceOf(AuthError);
    expect(error.status).toBe(400);
    expect(error.message).toMatch(pattern);
    expect(adminClient.auth.admin.createUser).not.toHaveBeenCalled();
  });

  it('treats non-object bodies as validation errors', async () => {
    const { service } = makeHarness();

    await expect(service.signup(null)).rejects.toMatchObject({ status: 400 });
    await expect(service.signup([])).rejects.toMatchObject({ status: 400 });
  });

  it('maps duplicate accounts to 409 without touching profiles', async () => {
    const { service, repo } = makeHarness({
      createUser: async () => ({
        data: { user: null },
        error: {
          code: 'email_exists',
          status: 422,
          message: 'A user with this email address has already been registered',
        },
      }),
    });

    await expect(
      service.signup({ name: 'Cricket Fan', email: 'fan@example.com', password: 'securepassword' }),
    ).rejects.toMatchObject({ name: 'AuthError', status: 409 });
    expect(repo.ensureFanProfile).not.toHaveBeenCalled();
  });

  it('maps provider weak-password, rate-limit and network failures', async () => {
    const weak = makeHarness({
      createUser: async () => ({
        data: { user: null },
        error: { code: 'weak_password', status: 422, message: 'Password is too weak' },
      }),
    });
    const limited = makeHarness({
      createUser: async () => ({
        data: { user: null },
        error: { code: 'over_request_rate_limit', status: 429, message: 'Rate limit exceeded' },
      }),
    });
    const offline = makeHarness({
      createUser: async () => {
        throw new TypeError('fetch failed');
      },
    });

    await expect(
      weak.service.signup({ name: 'Cricket Fan', email: 'fan@example.com', password: 'securepassword' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      limited.service.signup({ name: 'Cricket Fan', email: 'fan@example.com', password: 'securepassword' }),
    ).rejects.toMatchObject({ status: 429 });
    await expect(
      offline.service.signup({ name: 'Cricket Fan', email: 'fan@example.com', password: 'securepassword' }),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('cleans up the auth user when profile creation fails and returns a safe 500', async () => {
    const { service, adminClient } = makeHarness({
      ensureFanProfile: async () => {
        throw new Error('database unavailable');
      },
    });

    await expect(
      service.signup({ name: 'Cricket Fan', email: 'fan@example.com', password: 'securepassword' }),
    ).rejects.toMatchObject({ status: 500 });

    expect(adminClient.auth.admin.deleteUser).toHaveBeenCalledWith('user-1');
  });

  it('reports a partial failure honestly when profile creation and cleanup both fail', async () => {
    const { service } = makeHarness({
      ensureFanProfile: async () => {
        throw new Error('database unavailable');
      },
      deleteUser: async () => ({ data: null, error: { message: 'delete failed' } }),
    });

    await expect(
      service.signup({ name: 'Cricket Fan', email: 'fan@example.com', password: 'securepassword' }),
    ).rejects.toMatchObject({
      status: 500,
      message: expect.stringMatching(/created.*could not be saved/i),
    });
  });

  it('maps a profile email uniqueness conflict to 409 after cleanup', async () => {
    const conflict = Object.assign(new Error('duplicate key value'), { code: '23505' });
    const { service, adminClient } = makeHarness({
      ensureFanProfile: async () => {
        throw conflict;
      },
    });

    await expect(
      service.signup({ name: 'Cricket Fan', email: 'fan@example.com', password: 'securepassword' }),
    ).rejects.toMatchObject({ status: 409 });
    expect(adminClient.auth.admin.deleteUser).toHaveBeenCalledWith('user-1');
  });

  it('does not duplicate the account when automatic sign-in fails after creation', async () => {
    const { service, adminClient } = makeHarness({
      signIn: async () => ({
        data: { session: null, user: null },
        error: { code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' },
      }),
    });

    const error = await service
      .signup({ name: 'Cricket Fan', email: 'fan@example.com', password: 'securepassword' })
      .catch((caught) => caught);

    expect(error).toMatchObject({ status: 503 });
    expect(error.message).toMatch(/account was created/i);
    expect(error.message).toMatch(/log in/i);
    expect(adminClient.auth.admin.createUser).toHaveBeenCalledTimes(1);
  });
});

describe('login', () => {
  it('returns the role from the profiles table (admin) even when metadata disagrees', async () => {
    const { service, repo } = makeHarness({
      findById: async () => ({
        id: 'admin-1',
        name: 'Site Admin',
        email: 'admin@example.com',
        role: 'admin',
      }),
      signIn: async () => ({
        data: {
          session: { access_token: 'admin-token' },
          user: {
            id: 'admin-1',
            email: 'admin@example.com',
            user_metadata: { role: 'fan', name: 'Metadata Name' },
          },
        },
        error: null,
      }),
    });

    const result = await service.login({ email: 'Admin@Example.com ', password: 'adminpassword' });

    expect(result).toEqual({
      token: 'admin-token',
      user: {
        id: 'admin-1',
        name: 'Site Admin',
        email: 'admin@example.com',
        role: 'admin',
      },
    });
    expect(repo.ensureFanProfile).not.toHaveBeenCalled();
  });

  it('keeps a fan role even when Supabase metadata claims admin', async () => {
    const { service } = makeHarness({
      findById: async () => ({
        id: 'fan-1',
        name: 'Asha Fan',
        email: 'asha@example.com',
        role: 'fan',
      }),
      signIn: async () => ({
        data: {
          session: { access_token: 'fan-token' },
          user: {
            id: 'fan-1',
            email: 'asha@example.com',
            user_metadata: { role: 'admin' },
          },
        },
        error: null,
      }),
    });

    const result = await service.login({ email: 'asha@example.com', password: 'fanpassword' });

    expect(result.user.role).toBe('fan');
  });

  it('self-heals a missing profile as a fan using metadata or email fallback', async () => {
    const logger = { ...silentLogger, warn: vi.fn() };
    const { service, repo } = makeHarness({
      findById: async () => null,
      ensureFanProfile: async ({ id, name, email }) => ({ id, name, email, role: 'fan' }),
      signIn: async () => ({
        data: {
          session: { access_token: 'heal-token' },
          user: {
            id: 'user-42',
            email: 'Priya.Sharma@Example.com',
            user_metadata: { name: '  Priya   Sharma ' },
          },
        },
        error: null,
      }),
      logger,
    });

    const result = await service.login({
      email: 'priya.sharma@example.com',
      password: 'fanpassword',
    });

    expect(repo.ensureFanProfile).toHaveBeenCalledWith({
      id: 'user-42',
      name: 'Priya Sharma',
      email: 'priya.sharma@example.com',
    });
    expect(result.user).toMatchObject({ role: 'fan', name: 'Priya Sharma' });
    expect(logger.warn).toHaveBeenCalled();
  });

  it('maps invalid credentials, rate limits and provider outages', async () => {
    const invalid = makeHarness({
      signIn: async () => ({
        data: { session: null, user: null },
        error: { code: 'invalid_credentials', status: 400, message: 'Invalid login credentials' },
      }),
    });
    const limited = makeHarness({
      signIn: async () => ({
        data: { session: null, user: null },
        error: { status: 429, message: 'rate limit' },
      }),
    });
    const offline = makeHarness({
      signIn: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const dbDown = makeHarness({
      findById: async () => {
        throw new Error('db down');
      },
    });

    await expect(
      invalid.service.login({ email: 'fan@example.com', password: 'wrongpassword' }),
    ).rejects.toMatchObject({ status: 401, message: 'Invalid email or password.' });
    await expect(
      limited.service.login({ email: 'fan@example.com', password: 'securepassword' }),
    ).rejects.toMatchObject({ status: 429 });
    await expect(
      offline.service.login({ email: 'fan@example.com', password: 'securepassword' }),
    ).rejects.toMatchObject({ status: 503 });
    await expect(
      dbDown.service.login({ email: 'fan@example.com', password: 'securepassword' }),
    ).rejects.toMatchObject({ status: 503 });
  });

  it('validates login input', async () => {
    const { service, authClient } = makeHarness();

    await expect(service.login({ email: 'nope', password: 'x' })).rejects.toMatchObject({ status: 400 });
    await expect(service.login({ email: 'fan@example.com', password: '' })).rejects.toMatchObject({
      status: 400,
    });
    expect(authClient.auth.signInWithPassword).not.toHaveBeenCalled();
  });
});

describe('getUserFromToken', () => {
  it('verifies the token with Supabase and reads the role from profiles', async () => {
    const { service, adminClient } = makeHarness({
      getUser: async (token) => ({
        data: { user: { id: 'user-7', email: 'fan@example.com', user_metadata: { role: 'admin' } } },
        error: null,
      }),
      findById: async () => ({
        id: 'user-7',
        name: 'Verified Fan',
        email: 'fan@example.com',
        role: 'fan',
      }),
    });

    const user = await service.getUserFromToken('valid-token');

    expect(adminClient.auth.getUser).toHaveBeenCalledWith('valid-token');
    expect(user).toEqual({
      id: 'user-7',
      name: 'Verified Fan',
      email: 'fan@example.com',
      role: 'fan',
    });
  });

  it('rejects missing, invalid and expired tokens with 401', async () => {
    const { service, adminClient } = makeHarness();

    await expect(service.getUserFromToken('')).rejects.toMatchObject({ status: 401 });
    await expect(service.getUserFromToken(null)).rejects.toMatchObject({ status: 401 });
    expect(adminClient.auth.getUser).not.toHaveBeenCalled();

    await expect(service.getUserFromToken('bad-token')).rejects.toMatchObject({ status: 401 });
    expect(adminClient.auth.getUser).toHaveBeenCalledWith('bad-token');
  });

  it('returns 403 when the auth user has no trusted profile', async () => {
    const { service } = makeHarness({
      getUser: async () => ({ data: { user: { id: 'user-9' } }, error: null }),
      findById: async () => null,
    });

    await expect(service.getUserFromToken('valid-token')).rejects.toMatchObject({ status: 403 });
  });

  it('returns 503 when the provider or database is unavailable', async () => {
    const providerDown = makeHarness({
      getUser: async () => {
        throw new TypeError('fetch failed');
      },
    });
    const dbDown = makeHarness({
      getUser: async () => ({ data: { user: { id: 'user-9' } }, error: null }),
      findById: async () => {
        throw new Error('db down');
      },
    });

    await expect(providerDown.service.getUserFromToken('valid-token')).rejects.toMatchObject({
      status: 503,
    });
    await expect(dbDown.service.getUserFromToken('valid-token')).rejects.toMatchObject({
      status: 503,
    });
  });
});

describe('helpers', () => {
  it('sanitizes display names with email and constant fallbacks', () => {
    expect(sanitizeDisplayName('  Asha   Fan  ')).toBe('Asha Fan');
    expect(sanitizeDisplayName('', 'priya.sharma@example.com')).toBe('priya sharma');
    expect(sanitizeDisplayName(undefined, 'a@example.com')).toBe('Cricket Fan');
    expect(sanitizeDisplayName('x'.repeat(80))).toHaveLength(60);
  });

  it('provides an unavailable auth service for tests and unconfigured startup', async () => {
    const service = createUnavailableAuthService();

    await expect(service.signup({})).rejects.toMatchObject({ status: 503 });
    await expect(service.login({})).rejects.toMatchObject({ status: 503 });
    await expect(service.getUserFromToken('token')).rejects.toMatchObject({ status: 503 });
  });

  it('requires all dependencies when creating the auth service', () => {
    expect(() => createAuthService({})).toThrow(/requires/);
  });
});
