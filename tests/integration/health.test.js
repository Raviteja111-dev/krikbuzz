import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server/src/app.js';
import { parseEnv } from '../../server/src/config/env.js';
import { createLogger } from '../../server/src/utils/logger.js';

const silentLogger = createLogger({ silent: true });
const config = parseEnv({ NODE_ENV: 'test' });
const app = createApp({
  config,
  logger: silentLogger,
  staticDir: '/nonexistent-krikbuzz-static-dir-for-health-test',
});

describe('HTTP foundation contracts', () => {
  it('GET /api/health returns the exact health contract', async () => {
    const res = await request(app).get('/api/health');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('sets baseline security headers and hides x-powered-by', async () => {
    const res = await request(app).get('/api/health');

    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['x-powered-by']).toBeUndefined();
  });

  it('returns JSON 404 for unknown API routes', async () => {
    const res = await request(app).get('/api/does-not-exist');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ error: 'Not found' });
  });

  it('returns 426 JSON for a plain GET /ws without an upgrade', async () => {
    const res = await request(app).get('/ws?matchId=demo');

    expect(res.status).toBe(426);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ error: 'WebSocket upgrade required' });
  });

  it('returns JSON 400 for malformed JSON bodies', async () => {
    const res = await request(app)
      .post('/api/health')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid JSON body' });
  });

  it('returns JSON 503 for GET / when the frontend build is absent', async () => {
    const res = await request(app).get('/');

    expect(res.status).toBe(503);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body.error).toBe('Frontend build not found');
  });

  it('GET /api/ready returns 503 when no database pool is configured', async () => {
    const res = await request(app).get('/api/ready');

    expect(res.status).toBe(503);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ status: 'unavailable' });
  });

  it('GET /api/ready queries the database and returns 200 ready', async () => {
    const query = vi.fn(async () => ({ rows: [{ '?column?': 1 }] }));
    const readyApp = createApp({
      config,
      logger: silentLogger,
      staticDir: '/nonexistent-krikbuzz-static-dir-for-ready-test',
      dbPool: { query },
    });

    const res = await request(readyApp).get('/api/ready');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body).toEqual({ status: 'ready' });
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('GET /api/ready returns 503 when the database query fails', async () => {
    const readyApp = createApp({
      config,
      logger: silentLogger,
      staticDir: '/nonexistent-krikbuzz-static-dir-for-ready-failure-test',
      dbPool: {
        query: vi.fn(async () => {
          throw new Error('connection refused');
        }),
      },
    });

    const res = await request(readyApp).get('/api/ready');

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable' });
  });
});
