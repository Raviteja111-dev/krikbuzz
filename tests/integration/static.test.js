import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../server/src/app.js';
import { parseEnv } from '../../server/src/config/env.js';
import { createLogger } from '../../server/src/utils/logger.js';

const silentLogger = createLogger({ silent: true });
const config = parseEnv({ NODE_ENV: 'production' });

let tempDir;
let app;

beforeAll(() => {
  tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'krikbuzz-static-'));
  fs.mkdirSync(path.join(tempDir, 'assets'), { recursive: true });
  fs.writeFileSync(
    path.join(tempDir, 'index.html'),
    '<!doctype html><html lang="en"><body><div id="root">Krikbuzz test shell</div></body></html>',
  );
  fs.writeFileSync(path.join(tempDir, 'favicon.svg'), '<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  fs.writeFileSync(path.join(tempDir, 'assets', 'app-abc123.js'), 'console.log("krikbuzz");');

  app = createApp({ config, logger: silentLogger, staticDir: tempDir });
});

afterAll(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

describe('Production static serving and SPA fallback', () => {
  it('serves the SPA shell at the root', async () => {
    const res = await request(app).get('/');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.text).toContain('Krikbuzz test shell');
  });

  it('serves the SPA shell for client-side routes', async () => {
    const res = await request(app).get('/matches/demo');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
    expect(res.text).toContain('Krikbuzz test shell');
  });

  it('serves hashed assets with immutable caching', async () => {
    const res = await request(app).get('/assets/app-abc123.js');

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(res.text).toContain('krikbuzz');
  });

  it('does not send the SPA shell for unknown API routes', async () => {
    const res = await request(app).get('/api/unknown');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ error: 'Not found' });
  });

  it('does not send the SPA shell for unknown non-GET routes', async () => {
    const res = await request(app).post('/not-an-api-route');

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({ error: 'Not found' });
  });
});
