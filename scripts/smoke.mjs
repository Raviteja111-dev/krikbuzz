import { WebSocket } from 'ws';

const baseUrl = (process.argv[2] || process.env.SMOKE_BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const wsBaseUrl = baseUrl.replace(/^http/, 'ws');

const results = [];

function record(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
}

async function check(name, fn) {
  try {
    const detail = await fn();
    record(name, true, detail);
  } catch (error) {
    record(name, false, error.message);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  let homeHtml = '';

  await check('GET /api/health', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    const body = await res.json();
    assert(res.status === 200, `expected 200, got ${res.status}`);
    assert(body.status === 'ok', `unexpected body ${JSON.stringify(body)}`);
    return formatBody(body);
  });

  await check('GET / serves the SPA shell', async () => {
    const res = await fetch(`${baseUrl}/`);
    homeHtml = await res.text();
    assert(res.status === 200, `expected 200, got ${res.status}`);
    assert((res.headers.get('content-type') || '').includes('text/html'), 'expected text/html');
    assert(homeHtml.includes('Krikbuzz'), 'shell does not mention Krikbuzz');
    return `${homeHtml.length} bytes`;
  });

  await check('GET /matches/demo serves the SPA fallback', async () => {
    const res = await fetch(`${baseUrl}/matches/demo`);
    const body = await res.text();
    assert(res.status === 200, `expected 200, got ${res.status}`);
    assert(body.includes('<div id="root">'), 'missing root element');
    return 'html';
  });

  await check('GET /api/unknown returns JSON 404', async () => {
    const res = await fetch(`${baseUrl}/api/unknown`);
    const body = await res.json();
    assert(res.status === 404, `expected 404, got ${res.status}`);
    assert(body.error === 'Not found', `unexpected body ${JSON.stringify(body)}`);
    return formatBody(body);
  });

  await check('GET /api/auth/me rejects missing Bearer tokens with 401', async () => {
    const res = await fetch(`${baseUrl}/api/auth/me`);
    const body = await res.json();
    assert(res.status === 401, `expected 401, got ${res.status}`);
    assert(
      body.error === 'Authentication required',
      `unexpected body ${JSON.stringify(body)}`,
    );
    return formatBody(body);
  });

  await check('POST /api/auth/signup validates input before calling Supabase', async () => {
    const res = await fetch(`${baseUrl}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    const body = await res.json();
    assert(res.status === 400, `expected 400, got ${res.status}`);
    assert(typeof body.error === 'string' && body.error.length > 0, 'missing validation error');
    return formatBody(body);
  });

  const assetPath = homeHtml.match(/\/assets\/[^"']+\.js/)?.[0];
  await check('Built JS asset is served and cacheable', async () => {
    assert(assetPath, 'no built JS asset found in index.html');
    const res = await fetch(`${baseUrl}${assetPath}`);
    const body = await res.text();
    assert(res.status === 200, `expected 200, got ${res.status}`);
    assert(body.length > 1000, 'asset body unexpectedly small');
    const cacheControl = res.headers.get('cache-control') || '';
    assert(cacheControl.includes('immutable'), `unexpected cache-control: ${cacheControl}`);
    return `${assetPath} (${body.length} bytes)`;
  });

  await check('PWA manifest, service worker and icons are served', async () => {
    const manifestRes = await fetch(`${baseUrl}/manifest.webmanifest`);
    const manifest = await manifestRes.json();
    assert(manifestRes.status === 200, `manifest expected 200, got ${manifestRes.status}`);
    assert(manifest.display === 'standalone', 'manifest display should be standalone');
    assert(manifest.start_url === '/', 'manifest start_url should be /');
    assert(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'manifest icons missing');
    assert(homeHtml.includes('rel="manifest"'), 'index.html does not link the manifest');

    const swRes = await fetch(`${baseUrl}/sw.js`);
    const swBody = await swRes.text();
    assert(swRes.status === 200, `service worker expected 200, got ${swRes.status}`);
    assert(swBody.includes('krikbuzz-shell'), 'service worker cache name missing');

    const iconRes = await fetch(`${baseUrl}/icons/icon-192.png`);
    const iconBytes = new Uint8Array(await iconRes.arrayBuffer());
    assert(iconRes.status === 200, `icon expected 200, got ${iconRes.status}`);
    assert(
      iconBytes.length > 8 && iconBytes[0] === 137 && iconBytes[1] === 80,
      'icon is not a PNG',
    );
    return `${manifest.icons.length} icons, ${iconBytes.length} byte 192px icon`;
  });

  await check('WebSocket /ws accepts connection and answers ping', async () => {
    const pong = await new Promise((resolve, reject) => {
      const socket = new WebSocket(`${wsBaseUrl}/ws?matchId=demo&since=0`);
      const timer = setTimeout(() => {
        socket.terminate();
        reject(new Error('timed out waiting for pong'));
      }, 5000);

      socket.once('open', () => socket.send(JSON.stringify({ type: 'ping' })));
      socket.once('message', (data) => {
        clearTimeout(timer);
        socket.close();
        resolve(JSON.parse(data.toString('utf8')));
      });
      socket.once('error', (error) => {
        clearTimeout(timer);
        reject(error);
      });
      socket.once('unexpected-response', (req, res) => {
        clearTimeout(timer);
        reject(new Error(`upgrade rejected with ${res.statusCode}`));
      });
    });

    assert(pong.type === 'pong', `expected pong, got ${JSON.stringify(pong)}`);
    return 'pong received';
  });

  const failed = results.filter((result) => !result.ok);
  console.log(`\nSmoke summary: ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) process.exit(1);
}

function formatBody(body) {
  return JSON.stringify(body);
}

main().catch((error) => {
  console.error(`Smoke run failed: ${error.message}`);
  process.exit(1);
});
