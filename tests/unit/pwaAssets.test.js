import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const publicDir = path.resolve('client', 'public');
const read = (file) => fs.readFileSync(path.join(publicDir, file));

describe('PWA assets', () => {
  it('ships an installable web manifest with required icons', () => {
    const manifest = JSON.parse(read('manifest.webmanifest').toString('utf8'));
    expect(manifest).toMatchObject({
      name: 'Krikbuzz Live',
      short_name: 'Krikbuzz',
      start_url: '/',
      display: 'standalone',
      theme_color: '#070b14',
      background_color: '#070b14',
    });
    const sizes = manifest.icons.map((icon) => icon.sizes);
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
    for (const file of ['icons/icon-192.png', 'icons/icon-512.png', 'favicon.svg']) {
      expect(fs.existsSync(path.join(publicDir, file))).toBe(true);
    }
    const png = read('icons/icon-192.png');
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    expect(read('icons/icon-512.png').length).toBeGreaterThan(png.length);
  });

  it('service worker caches the app shell and never intercepts API or WebSocket requests', () => {
    const worker = read('sw.js').toString('utf8');
    expect(worker).toContain("const CACHE_NAME = 'krikbuzz-shell-v1'");
    expect(worker).toContain("'/index.html'");
    expect(worker).toContain("url.pathname.startsWith('/api/')");
    expect(worker).toContain("url.pathname.startsWith('/ws')");
    expect(worker).toContain('self.skipWaiting()');
    expect(worker).toContain("request.mode === 'navigate'");
    expect(worker).not.toContain('localStorage');
  });

  it('index.html links the manifest and Apple touch icon', () => {
    const html = fs.readFileSync(path.resolve('client', 'index.html'), 'utf8');
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(html).toContain('rel="apple-touch-icon" href="/icons/icon-192.png"');
  });
});
