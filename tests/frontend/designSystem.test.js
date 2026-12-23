import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const clientDir = path.resolve('client');
const read = (...parts) => fs.readFileSync(path.join(clientDir, ...parts), 'utf8');

describe('broadcast design system foundation', () => {
  it('self-hosts the display, body and numeric font families via Fontsource', () => {
    const pkg = JSON.parse(read('package.json'));
    for (const dependency of [
      '@fontsource/inter',
      '@fontsource/barlow-condensed',
      '@fontsource/jetbrains-mono',
    ]) {
      expect(pkg.dependencies).toHaveProperty(dependency);
    }

    const entry = read('src', 'main.jsx');
    expect(entry).toContain("import '@fontsource/inter/latin-400.css'");
    expect(entry).toContain("import '@fontsource/inter/latin-700.css'");
    expect(entry).toContain("import '@fontsource/barlow-condensed/latin-700.css'");
    expect(entry).toContain("import '@fontsource/barlow-condensed/latin-800.css'");
    expect(entry).toContain("import '@fontsource/jetbrains-mono/latin-500.css'");
  });

  it('exposes broadcast tokens, gradients and motion in the Tailwind theme', () => {
    const config = read('tailwind.config.js');
    expect(config).toContain("display: ['Barlow Condensed'");
    expect(config).toContain("sans: ['Inter'");
    expect(config).toContain("mono: ['JetBrains Mono'");
    expect(config).toContain('signal:');
    expect(config).toContain('score:');
    expect(config).toContain("'stadium-light'");
    expect(config).toContain("'pitch-grid'");
    expect(config).toContain("'score-pop'");
    expect(config).toContain('marquee:');
    expect(config).toContain('out-expo');
  });

  it('ships reusable broadcast component and utility classes with reduced-motion support', () => {
    const css = read('src', 'styles', 'index.css');
    for (const className of [
      '.card-elevated',
      '.glass',
      '.eyebrow',
      '.section-title',
      '.score-display',
      '.stat-tile',
      '.btn-primary',
      '.btn-secondary',
      '.badge-live',
      '.broadcast-frame',
      '.skeleton',
      '.no-scrollbar',
    ]) {
      expect(css).toContain(className);
    }
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
  });
});
