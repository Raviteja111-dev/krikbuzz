import { useCallback, useEffect, useRef, useState } from 'react';
import './IntroVideo.css';

export const KRIKBUZZ_INTRO_SESSION_KEY = 'krikbuzz-intro-played';

const legacySessionKeys = ['krikbuzzLiveIntroPlayed'];

export function hasIntroPlayed() {
  try {
    if (typeof window === 'undefined') return false;
    return (
      window.sessionStorage.getItem(KRIKBUZZ_INTRO_SESSION_KEY) === 'true' ||
      legacySessionKeys.some((key) => window.sessionStorage.getItem(key) === 'true')
    );
  } catch {
    return false;
  }
}

function rememberIntroPlayed() {
  try {
    window.sessionStorage.setItem(KRIKBUZZ_INTRO_SESSION_KEY, 'true');
    legacySessionKeys.forEach((key) => window.sessionStorage.setItem(key, 'true'));
  } catch {
    // The intro can still finish when storage is unavailable.
  }
}

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export default function IntroVideo({ onComplete }) {
  const dialogRef = useRef(null);
  const skipRef = useRef(null);
  const completionTimerRef = useRef(null);
  const exitingRef = useRef(false);
  const previouslyFocusedRef = useRef(null);
  const onCompleteRef = useRef(onComplete);
  const [status, setStatus] = useState('loading');
  const [isExiting, setIsExiting] = useState(false);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const finish = useCallback(() => {
    if (exitingRef.current) return;
    exitingRef.current = true;
    setIsExiting(true);
    rememberIntroPlayed();
    completionTimerRef.current = window.setTimeout(
      () => onCompleteRef.current?.(),
      prefersReducedMotion() ? 40 : 650,
    );
  }, []);

  useEffect(() => {
    previouslyFocusedRef.current = document.activeElement;

    const focusTimer = window.setTimeout(() => {
      skipRef.current?.focus?.();
    }, 0);

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish();
        return;
      }
      if (event.key !== 'Tab') return;

      const dialog = dialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(
        dialog.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => !element.hasAttribute('disabled') && element.tabIndex !== -1);

      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;

      if (event.shiftKey) {
        if (active === first || !dialog.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !dialog.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      if (completionTimerRef.current) window.clearTimeout(completionTimerRef.current);
      document.removeEventListener('keydown', handleKeyDown);
      const previous = previouslyFocusedRef.current;
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) {
        previous.focus();
      }
    };
  }, [finish]);

  useEffect(() => {
    if (prefersReducedMotion()) finish();
  }, [finish]);

  const handleGifLoaded = () => {
    if (completionTimerRef.current || exitingRef.current) return;
    setStatus('playing');
    completionTimerRef.current = window.setTimeout(finish, 2160);
  };

  const handleGifError = () => {
    if (exitingRef.current) return;
    setStatus('unavailable');
  };

  return (
    <div
      ref={dialogRef}
      className={`intro-video${isExiting ? ' intro-video--exiting' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Krikbuzz Live introduction"
      data-testid="intro-video"
      tabIndex={-1}
    >
      <img
        className="intro-video__media"
        src="/videos/krikbuzz-intro.gif"
        alt=""
        aria-hidden="true"
        onLoad={handleGifLoaded}
        onError={handleGifError}
      />

      {status !== 'playing' ? (
        <div className="intro-video__fallback" role="status" aria-live="polite">
          <div className="intro-video__brand" aria-label="Krikbuzz Live">
            <span className="intro-video__ball" aria-hidden="true" />
            <span className="intro-video__name">Krikbuzz</span>
            <span className="intro-video__live">Live</span>
          </div>
          {status === 'unavailable' ? (
            <>
              <p className="intro-video__message">Intro video unavailable</p>
              <button type="button" className="intro-video__start" onClick={finish}>
                Enter Krikbuzz Live
              </button>
            </>
          ) : (
            <p className="intro-video__message">Loading Krikbuzz Live…</p>
          )}
        </div>
      ) : null}

      <button ref={skipRef} type="button" className="intro-video__skip" onClick={finish}>
        Skip Intro
      </button>
    </div>
  );
}
