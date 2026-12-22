import path from 'node:path';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../server/src/app.js';
import { parseEnv } from '../../server/src/config/env.js';
import { createAuthMiddleware } from '../../server/src/middleware/auth.js';
import { createRateLimiter } from '../../server/src/middleware/rateLimit.js';
import { AuthError } from '../../server/src/services/auth.service.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };
const config = parseEnv({ NODE_ENV: 'test' });
const missingStaticDir = path.resolve('tests', '.missing-static-dir');

const fanUser = {
  id: 'fan-1',
  name: 'Asha Fan',
  email: 'asha@example.com',
  role: 'fan',
};

const adminUser = {
  id: 'admin-1',
  name: 'Site Admin',
  email: 'admin@example.com',
  role: 'admin',
};

function createFakeAuthService(overrides = {}) {
  return {
    signup: vi.fn(async () => ({ token: 'signup-token', user: fanUser })),
    login: vi.fn(async () => ({ token: 'login-token', user: fanUser })),
    getUserFromToken: vi.fn(async (token) => {
      if (token === 'fan-token') return fanUser;
      if (token === 'admin-token') return adminUser;
      throw new AuthError('Invalid or expired token.', { status: 401 });
    }),
    ...overrides,
  };
}

function buildApp(authService) {
  return createApp({
    config,
    logger: silentLogger,
    staticDir: missingStaticDir,
    authService,
  });
}

describe('auth HTTP routes', () => {
  it('POST /api/auth/signup returns 201 with token and fan user', async () => {
    const authService = createFakeAuthService();
    const app = buildApp(authService);
    const body = {
      name: 'Asha Fan',
      email: 'asha@example.com',
      password: 'securepassword',
      role: 'admin',
    };

    const response = await request(app).post('/api/auth/signup').send(body);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({ token: 'signup-token', user: fanUser });
    expect(authService.signup).toHaveBeenCalledWith(body);
  });

  it('POST /api/auth/login returns 200 with token and user', async () => {
    const authService = createFakeAuthService({
      login: vi.fn(async () => ({ token: 'admin-token', user: adminUser })),
    });
    const app = buildApp(authService);

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'adminpassword' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ token: 'admin-token', user: adminUser });
    expect(authService.login).toHaveBeenCalledWith({
      email: 'admin@example.com',
      password: 'adminpassword',
    });
  });

  it('maps AuthError statuses and messages to JSON error responses', async () => {
    const cases = [
      [new AuthError('Enter a valid email address.', { status: 400 }), 400],
      [new AuthError('An account with this email already exists.', { status: 409 }), 409],
      [new AuthError('Too many signup attempts. Please try again later.', { status: 429 }), 429],
      [new AuthError('Profile could not be saved.', { status: 500 }), 500],
      [new AuthError('Authentication service is unavailable.', { status: 503 }), 503],
    ];

    for (const [error, status] of cases) {
      const app = buildApp(
        createFakeAuthService({
          signup: vi.fn(async () => {
            throw error;
          }),
        }),
      );
      const response = await request(app).post('/api/auth/signup').send({});
      expect(response.status).toBe(status);
      expect(response.body).toEqual({ error: error.message });
    }
  });

  it('does not leak unexpected errors from auth handlers', async () => {
    const authService = createFakeAuthService({
      signup: vi.fn(async () => {
        throw new Error('sensitive internals');
      }),
    });
    const app = buildApp(authService);

    const response = await request(app).post('/api/auth/signup').send({});

    expect(response.status).toBe(500);
    expect(response.body).toEqual({ error: 'Internal server error' });
    expect(JSON.stringify(response.body)).not.toContain('sensitive internals');
  });

  it('returns 503 from auth routes when the server has no auth configuration', async () => {
    const app = createApp({ config, logger: silentLogger, staticDir: missingStaticDir });

    const signup = await request(app).post('/api/auth/signup').send({});
    const login = await request(app).post('/api/auth/login').send({});
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer some-token');

    expect(signup.status).toBe(503);
    expect(login.status).toBe(503);
    expect(me.status).toBe(503);
  });

  it('GET /api/auth/me requires a Bearer token and returns the trusted user', async () => {
    const authService = createFakeAuthService();
    const app = buildApp(authService);

    const missing = await request(app).get('/api/auth/me');
    expect(missing.status).toBe(401);
    expect(missing.body).toEqual({ error: 'Authentication required' });

    const wrongScheme = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Token fan-token');
    expect(wrongScheme.status).toBe(401);

    const malformed = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer');
    expect(malformed.status).toBe(401);
    expect(authService.getUserFromToken).not.toHaveBeenCalled();

    const ok = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer fan-token');
    expect(ok.status).toBe(200);
    expect(ok.headers['cache-control']).toBe('no-store');
    expect(ok.body).toEqual({ user: fanUser });
    expect(authService.getUserFromToken).toHaveBeenCalledWith('fan-token');
  });

  it('maps token verification errors and passes unexpected failures to the error handler', async () => {
    const authService = createFakeAuthService({
      getUserFromToken: vi.fn(async (token) => {
        if (token === 'bad') throw new AuthError('Invalid or expired token.', { status: 401 });
        if (token === 'orphan') {
          throw new AuthError('Your account profile is not available.', { status: 403 });
        }
        throw new Error('unexpected failure');
      }),
    });
    const app = buildApp(authService);

    const invalid = await request(app).get('/api/auth/me').set('Authorization', 'Bearer bad');
    expect(invalid.status).toBe(401);
    expect(invalid.body).toEqual({ error: 'Invalid or expired token.' });

    const orphan = await request(app).get('/api/auth/me').set('Authorization', 'Bearer orphan');
    expect(orphan.status).toBe(403);

    const crashed = await request(app).get('/api/auth/me').set('Authorization', 'Bearer boom');
    expect(crashed.status).toBe(503);
    expect(crashed.body).toEqual({
      error: 'Authentication service is temporarily unavailable.',
    });
  });

  it('keeps the /api 404 fallback for unknown auth sub-routes', async () => {
    const response = await request(buildApp(createFakeAuthService())).get('/api/auth/unknown');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: 'Not found' });
  });
});

describe('auth middleware role enforcement', () => {
  function createMiniApp(authService) {
    const app = express();
    app.use(express.json());
    const middleware = createAuthMiddleware({ authService, logger: silentLogger });
    app.get('/fan', middleware.authenticate, middleware.requireFan, (req, res) => {
      res.json({ user: req.user });
    });
    app.get('/admin', middleware.authenticate, middleware.requireAdmin, (req, res) => {
      res.json({ user: req.user });
    });
    return app;
  }

  it('allows fans on fan routes and denies them on admin routes', async () => {
    const app = createMiniApp(createFakeAuthService());

    const fanRoute = await request(app).get('/fan').set('Authorization', 'Bearer fan-token');
    expect(fanRoute.status).toBe(200);
    expect(fanRoute.body.user.role).toBe('fan');

    const adminRoute = await request(app)
      .get('/admin')
      .set('Authorization', 'Bearer fan-token');
    expect(adminRoute.status).toBe(403);
    expect(adminRoute.body).toEqual({ error: 'Admin access required' });
  });

  it('allows admins on both fan and admin routes', async () => {
    const app = createMiniApp(createFakeAuthService());

    const fanRoute = await request(app).get('/fan').set('Authorization', 'Bearer admin-token');
    const adminRoute = await request(app)
      .get('/admin')
      .set('Authorization', 'Bearer admin-token');

    expect(fanRoute.status).toBe(200);
    expect(adminRoute.status).toBe(200);
    expect(adminRoute.body.user).toEqual(adminUser);
  });

  it('requires authentication before any role check', async () => {
    const app = createMiniApp(createFakeAuthService());

    const noHeader = await request(app).get('/admin');
    expect(noHeader.status).toBe(401);
    expect(noHeader.body).toEqual({ error: 'Authentication required' });

    const invalidToken = await request(app)
      .get('/admin')
      .set('Authorization', 'Bearer bad-token');
    expect(invalidToken.status).toBe(401);
  });

  it('rejects unknown roles and users without a role', async () => {
    const authService = createFakeAuthService({
      getUserFromToken: vi.fn(async (token) => {
        if (token === 'odd-role') return { id: 'u1', name: 'Odd', email: 'odd@example.com', role: 'superadmin' };
        return { id: 'u2', name: 'No Role', email: 'norole@example.com' };
      }),
    });
    const app = createMiniApp(authService);

    const oddFan = await request(app).get('/fan').set('Authorization', 'Bearer odd-role');
    const oddAdmin = await request(app).get('/admin').set('Authorization', 'Bearer odd-role');
    const noRole = await request(app).get('/fan').set('Authorization', 'Bearer no-role');

    expect(oddFan.status).toBe(403);
    expect(oddAdmin.status).toBe(403);
    expect(noRole.status).toBe(401);
  });
});

describe('createRateLimiter', () => {
  function callLimiter(limiter, ip = '203.0.113.5') {
    const headers = {};
    const result = { headers, status: 200, body: null, nextCalled: false };
    const req = { ip, socket: {} };
    const res = {
      setHeader(name, value) {
        headers[name] = value;
      },
      status(code) {
        result.status = code;
        return this;
      },
      json(body) {
        result.body = body;
        return this;
      },
    };
    limiter(req, res, () => {
      result.nextCalled = true;
    });
    return result;
  }

  it('allows requests up to the limit then returns 429 with Retry-After', () => {
    let current = 1_000_000;
    const limiter = createRateLimiter({
      windowMs: 10_000,
      max: 2,
      message: 'Slow down.',
      now: () => current,
    });

    expect(callLimiter(limiter).nextCalled).toBe(true);
    expect(callLimiter(limiter).nextCalled).toBe(true);

    const blocked = callLimiter(limiter);
    expect(blocked.nextCalled).toBe(false);
    expect(blocked.status).toBe(429);
    expect(blocked.body).toEqual({ error: 'Slow down.' });
    expect(blocked.headers['Retry-After']).toBe('10');

    expect(callLimiter(limiter, '198.51.100.9').nextCalled).toBe(true);

    current += 10_000;
    expect(callLimiter(limiter).nextCalled).toBe(true);
  });

  it('can be reset manually for tests', () => {
    const limiter = createRateLimiter({ max: 1, windowMs: 10_000 });
    expect(callLimiter(limiter).nextCalled).toBe(true);
    expect(callLimiter(limiter).status).toBe(429);
    limiter.reset();
    expect(callLimiter(limiter).nextCalled).toBe(true);
  });
});
