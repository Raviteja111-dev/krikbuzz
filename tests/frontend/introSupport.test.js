// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canRenderCinematicIntro,
  hasWebGLSupport,
  prefersReducedMotion,
} from '../../client/src/components/intro3d/introSupport.js';

function stubMatchMedia(matches) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? matches : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe('cinematic intro capability detection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('detects reduced motion from matchMedia', () => {
    stubMatchMedia(true);
    expect(prefersReducedMotion()).toBe(true);

    stubMatchMedia(false);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('reports no WebGL support when the browser lacks WebGLRenderingContext', () => {
    expect(typeof window.WebGLRenderingContext).toBe('undefined');
    expect(hasWebGLSupport()).toBe(false);
  });

  it('reports WebGL support only when a context can be created', () => {
    vi.stubGlobal('WebGLRenderingContext', function WebGLRenderingContext() {});
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext');

    getContext.mockImplementation(() => ({}));
    expect(hasWebGLSupport()).toBe(true);

    getContext.mockImplementation(() => null);
    expect(hasWebGLSupport()).toBe(false);

    getContext.mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(hasWebGLSupport()).toBe(false);
  });

  it('disables the animated scene for reduced motion or missing WebGL', () => {
    expect(canRenderCinematicIntro({ reducedMotion: false, webgl: true })).toBe(true);
    expect(canRenderCinematicIntro({ reducedMotion: true, webgl: true })).toBe(false);
    expect(canRenderCinematicIntro({ reducedMotion: false, webgl: false })).toBe(false);
    expect(canRenderCinematicIntro({ reducedMotion: true, webgl: false })).toBe(false);
  });
});
