// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import CinematicIntro from '../../client/src/components/intro3d/CinematicIntro.jsx';

describe('cinematic intro frame', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('shows the static stadium artwork when WebGL is unavailable', () => {
    render(<CinematicIntro />);

    const frame = screen.getByTestId('cinematic-intro');
    expect(frame).toHaveAttribute('data-mode', 'still');
    expect(frame).toHaveAccessibleName('Stylised cricket stadium under floodlights');
    expect(screen.getByTestId('cinematic-intro-still')).toBeInTheDocument();
    expect(screen.getByText('Static view')).toBeInTheDocument();
    expect(screen.queryByTestId('cinematic-intro-canvas')).not.toBeInTheDocument();
  });

  it('shows the static stadium artwork when reduced motion is requested', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({
        matches: true,
        media: '(prefers-reduced-motion: reduce)',
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );

    render(<CinematicIntro />);

    expect(screen.getByTestId('cinematic-intro')).toHaveAttribute('data-mode', 'still');
    expect(screen.getByTestId('cinematic-intro-still')).toBeInTheDocument();
    expect(screen.queryByTestId('cinematic-intro-canvas')).not.toBeInTheDocument();
  });
});
