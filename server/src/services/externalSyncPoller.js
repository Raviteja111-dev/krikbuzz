import { logger as defaultLogger } from '../utils/logger.js';

export function createExternalSyncPoller({
  service,
  intervalMs = 3_600_000,
  enabled = true,
  logger = defaultLogger,
} = {}) {
  if (!service || typeof service.syncOnce !== 'function') {
    throw new Error('createExternalSyncPoller requires an external matches service');
  }

  let timer = null;
  let started = false;
  let inFlight = null;
  let lastResult = null;

  function runCycle() {
    if (!started) return Promise.resolve(null);
    if (inFlight) return inFlight;
    inFlight = Promise.resolve()
      .then(() => service.syncOnce())
      .then((result) => {
        lastResult = result;
        if (result?.ok) {
          logger.info('CricketData sync completed', {
            synced: result.synced,
            changed: result.changed,
            scorecards: result.scorecards,
            commentary: result.commentary,
            quotaExhausted: Boolean(result.quota_exhausted),
          });
        } else if (!result?.skipped) {
          logger.warn('CricketData sync did not complete', {
            code: result?.error ?? 'UNKNOWN',
          });
        }
        return result;
      })
      .catch((error) => {
        logger.warn('CricketData sync cycle failed', { code: error?.code ?? 'UNEXPECTED' });
        return null;
      })
      .finally(() => {
        inFlight = null;
      });
    return inFlight;
  }

  function start() {
    if (!enabled || started) return false;
    if (typeof service.isReady === 'function' && !service.isReady()) return false;
    started = true;
    void runCycle();
    timer = setInterval(() => {
      void runCycle();
    }, intervalMs);
    timer.unref?.();
    return true;
  }

  async function stop() {
    started = false;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
    if (inFlight) {
      await inFlight.catch(() => {});
    }
    return true;
  }

  function getState() {
    return {
      running: started,
      intervalMs,
      lastResult: lastResult
        ? {
            ok: Boolean(lastResult.ok),
            skipped: Boolean(lastResult.skipped),
            reason: lastResult.reason ?? null,
            error: lastResult.error ?? null,
            synced: lastResult.synced ?? 0,
            changed: lastResult.changed ?? 0,
          }
        : null,
    };
  }

  return { start, stop, syncNow: () => runCycle(), getState };
}
