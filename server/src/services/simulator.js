import { logger as defaultLogger } from '../utils/logger.js';

export const DEFAULT_SIMULATOR_INTERVAL_MS = 2500;
export const DEFAULT_GAP_BUDGET_MS = 3000;
export const BASE_RETRY_BACKOFF_MS = 250;

export function createSimulator({
  matchId = 'demo',
  intervalMs = DEFAULT_SIMULATOR_INTERVAL_MS,
  enabled = true,
  simulateOnce,
  acquireLock,
  logger = defaultLogger,
  now = Date.now,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
  gapBudgetMs = DEFAULT_GAP_BUDGET_MS,
  maxBackoffMs = intervalMs,
} = {}) {
  if (typeof simulateOnce !== 'function') {
    throw new Error('createSimulator requires a simulateOnce function');
  }
  if (typeof acquireLock !== 'function') {
    throw new Error('createSimulator requires an acquireLock function');
  }

  let running = false;
  let timer = null;
  let inFlight = null;
  let lock = null;
  let nextDeadline = 0;
  let lastCommittedAt = null;
  let failures = 0;
  let deliveries = 0;

  const clearScheduled = () => {
    if (timer !== null) {
      clearTimer(timer);
      timer = null;
    }
  };

  const releaseLock = async () => {
    if (!lock) return;
    const held = lock;
    lock = null;
    try {
      await held.release();
    } catch (error) {
      logger.warn('Simulator lock release failed', { matchId, message: error?.message });
    }
  };

  const ensureLock = async () => {
    if (lock) {
      let alive = true;
      try {
        alive = typeof lock.ping === 'function' ? await lock.ping() : true;
      } catch {
        alive = false;
      }
      if (alive) return true;
      await releaseLock();
    }

    try {
      lock = await acquireLock();
    } catch (error) {
      logger.warn('Simulator lock acquisition failed', {
        matchId,
        message: error?.message,
      });
      lock = null;
    }
    return Boolean(lock);
  };

  const runTick = async () => {
    try {
      const locked = await ensureLock();
      if (!locked) {
        failures += 1;
        return;
      }

      const result = await simulateOnce(matchId, { source: 'simulator' });
      deliveries += 1;

      const committedAt = Date.parse(result?.ball?.created_at ?? '');
      const observedAt = Number.isFinite(committedAt) ? committedAt : now();
      if (lastCommittedAt !== null && observedAt - lastCommittedAt > gapBudgetMs) {
        logger.warn('Simulator delivery gap exceeded budget', {
          matchId,
          gapMs: observedAt - lastCommittedAt,
          budgetMs: gapBudgetMs,
          seq: result?.seq,
        });
      }
      lastCommittedAt = observedAt;
      failures = 0;
    } catch (error) {
      failures += 1;
      logger.warn('Simulator delivery failed; will retry', {
        matchId,
        failure: failures,
        message: error?.message,
      });
    }
  };

  const schedule = (delayMs) => {
    if (!running || timer !== null) return;
    timer = setTimer(() => {
      timer = null;
      if (!running) return;
      inFlight = runTick().finally(() => {
        inFlight = null;
        scheduleAfterTick();
      });
    }, Math.max(0, Math.round(delayMs)));
    timer?.unref?.();
  };

  const scheduleAfterTick = () => {
    if (!running) return;
    const current = now();

    if (failures > 0) {
      const exponent = Math.min(failures - 1, 10);
      const backoff = Math.min(maxBackoffMs, BASE_RETRY_BACKOFF_MS * 2 ** exponent);
      nextDeadline = current + backoff;
    } else {
      nextDeadline = Math.max(nextDeadline + intervalMs, current);
    }

    schedule(nextDeadline - current);
  };

  const start = () => {
    if (!enabled || running) return false;
    running = true;
    failures = 0;
    nextDeadline = now();
    schedule(0);
    return true;
  };

  const stop = async () => {
    const wasRunning = running;
    running = false;
    clearScheduled();
    if (inFlight) {
      try {
        await inFlight;
      } catch {
        // runTick handles its own errors.
      }
      inFlight = null;
    }
    await releaseLock();
    return wasRunning;
  };

  const getState = () => ({
    running,
    hasLock: Boolean(lock),
    failures,
    deliveries,
    nextDeadline,
    lastCommittedAt,
  });

  return { start, stop, getState };
}
