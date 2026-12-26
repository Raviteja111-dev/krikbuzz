// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { readFileSync } from 'node:fs';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import IntroVideo, { hasIntroPlayed } from '../../client/src/components/IntroVideo.jsx';

function stubMotion(reduced = false) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query) => ({
      matches: query === '(prefers-reduced-motion: reduce)' ? reduced : false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

function IntroHarness() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open intro
      </button>
      {open ? <IntroVideo onComplete={() => setOpen(false)} /> : null}
    </>
  );
}

describe('IntroVideo accessibility and session behavior', () => {
  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('moves focus into the dialog, traps Tab, finishes on Escape and restores focus', async () => {
    stubMotion(false);
    render(<IntroHarness />);
    const trigger = screen.getByRole('button', { name: 'Open intro' });
    trigger.focus();
    fireEvent.click(trigger);

    const skip = screen.getByRole('button', { name: 'Skip Intro' });
    await waitFor(() => expect(skip).toHaveFocus());
    const gif = screen.getByTestId('intro-video').querySelector('img');
    fireEvent.error(gif);

    const start = screen.getByRole('button', { name: 'Enter Krikbuzz Live' });
    skip.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(start).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(skip).toHaveFocus();

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(trigger).toHaveFocus(), { timeout: 2000 });
    expect(hasIntroPlayed()).toBe(true);
  });

  it('exposes a modal dialog, allows skipping, and keeps the GIF contained', async () => {
    stubMotion(false);
    const onComplete = vi.fn();
    render(<IntroVideo onComplete={onComplete} />);

    const dialog = screen.getByRole('dialog', { name: 'Krikbuzz Live introduction' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    const gif = dialog.querySelector('img');
    expect(gif).toBeInTheDocument();
    const stylesheet = readFileSync('client/src/components/IntroVideo.css', 'utf8');
    expect(stylesheet).toContain('object-fit: contain');

    fireEvent.click(screen.getByRole('button', { name: 'Skip Intro' }));
    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(hasIntroPlayed()).toBe(true);
  });

  it('finishes immediately for reduced motion and remembers it in sessionStorage', async () => {
    stubMotion(true);
    const onComplete = vi.fn();
    render(<IntroVideo onComplete={onComplete} />);

    await waitFor(() => expect(onComplete).toHaveBeenCalledTimes(1), { timeout: 1000 });
    expect(hasIntroPlayed()).toBe(true);
    expect(window.sessionStorage.getItem('krikbuzz-intro-played')).toBe('true');
  });
});
