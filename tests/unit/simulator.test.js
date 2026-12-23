import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GAP_BUDGET_MS,
  DEFAULT_SIMULATOR_INTERVAL_MS,
  createSimulator,
} from '../../server/src/services/simulator.js';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, timeoutMs = 1500) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (predicate()) return;
    await delay(5);
  }
  throw new Error('Timed out waiting for condition');
}

function createLogger() {
  return {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
}

function createMemoryLockFactory() {
  let held = false;
  let releases = 0;
  const acquireLock = vi.fn(async () => {
    if (held) return null;
    held = true;
    let released = false;
    return {
      async ping() {
        return true;
      },
      async release() {
        if (released) return;
        released = true;
        held = false;
        releases += 1;
      },
    };
  });
  return { acquireLock, isHeld: () => held, releases: () => releases };
}

const activeSimulators = [];

afterEach(async () => {
  while (activeSimulators.length > 0) {
    await activeSimulators.pop().stop();
  }
  vi.useRealTimers();
});

describe('simulator', () => {
  it('uses the authoritative 2500 ms cadence and 3000 ms gap budget defaults', () => {
    expect(DEFAULT_SIMULATOR_INTERVAL_MS).toBe(2500);
    expect(DEFAULT_GAP_BUDGET_MS).toBe(3000);
  });

  it('runs deadline-scheduled deliveries without overlapping runs', async () => {
    let active = 0;
    let maxActive = 0;
    let count = 0;
    const simulateOnce = vi.fn(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await delay(4);
      count += 1;
      active -= 1;
      return { seq: count, ball: { created_at: new Date().toISOString() } };
    });
    const lock = createMemoryLockFactory();
    const simulator = createSimulator({
      intervalMs: 25,
      simulateOnce,
      acquireLock: lock.acquireLock,
      logger: createLogger(),
    });
    activeSimulators.push(simulator);

    expect(simulator.start()).toBe(true);
    expect(simulator.start()).toBe(false);
    await waitFor(() => count >= 3);

    expect(maxActive).toBe(1);
    expect(simulator.getState()).toMatchObject({ running: true, hasLock: true, failures: 0 });
    await simulator.stop();
    expect(lock.isHeld()).toBe(false);
    expect(lock.releases()).toBe(1);
    expect(simulator.getState().running).toBe(false);
  });

  it('keeps only one writer when another simulator cannot acquire the lock', async () => {
    const lock = createMemoryLockFactory();
    const calls = [0, 0];
    const makeSimulator = (index) => {
      const simulator = createSimulator({
        intervalMs: 15,
        simulateOnce: async () => {
          calls[index] += 1;
          return { seq: calls[index], ball: { created_at: new Date().toISOString() } };
        },
        acquireLock: lock.acquireLock,
        logger: createLogger(),
      });
      activeSimulators.push(simulator);
      return simulator;
    };

    const first = makeSimulator(0);
    const second = makeSimulator(1);
    first.start();
    await waitFor(() => calls[0] >= 2);

    second.start();
    await delay(60);

    expect(calls[0]).toBeGreaterThanOrEqual(2);
    expect(calls[1]).toBe(0);
    expect(second.getState()).toMatchObject({ running: true, hasLock: false });
    expect(second.getState().failures).toBeGreaterThan(0);

    await second.stop();
    expect(lock.isHeld()).toBe(true);
    await first.stop();
    expect(lock.isHeld()).toBe(false);
  });

  it('retries lock acquisition and delivery failures with bounded backoff', async () => {
    let attempts = 0;
    const acquireLock = vi.fn(async () => {
      attempts += 1;
      if (attempts < 3) return null;
      return { ping: async () => true, release: async () => {} };
    });

    let deliveries = 0;
    const logger = createLogger();
    const simulator = createSimulator({
      intervalMs: 20,
      simulateOnce: async () => {
        deliveries += 1;
        if (deliveries < 3) throw new Error('temporary database outage');
        return { seq: deliveries, ball: { created_at: new Date().toISOString() } };
      },
      acquireLock,
      logger,
    });
    activeSimulators.push(simulator);

    simulator.start();
    await waitFor(() => simulator.getState().deliveries >= 1, 2500);

    expect(acquireLock.mock.calls.length).toBeGreaterThanOrEqual(3);
    expect(simulator.getState().failures).toBe(0);
    expect(deliveries).toBe(3);
    const messages = logger.warn.mock.calls.map(([message]) => message);
    expect(messages).toContain('Simulator delivery failed; will retry');
    expect(messages.filter((message) => message === 'Simulator delivery failed; will retry')).toHaveLength(2);
  });

  it('logs a warning when committed delivery timestamps exceed the gap budget', async () => {
    const base = Date.parse('2026-12-22T13:00:00.000Z');
    const offsets = [0, 4000, 6500];
    let index = 0;
    const logger = createLogger();
    const simulator = createSimulator({
      intervalMs: 15,
      simulateOnce: async () => {
        const current = index;
        index += 1;
        return {
          seq: current + 1,
          ball: { created_at: new Date(base + offsets[current]).toISOString() },
        };
      },
      acquireLock: async () => ({ ping: async () => true, release: async () => {} }),
      logger,
    });
    activeSimulators.push(simulator);

    simulator.start();
    await waitFor(() => simulator.getState().deliveries >= 3);

    const gapWarnings = logger.warn.mock.calls.filter(
      ([message]) => message === 'Simulator delivery gap exceeded budget',
    );
    expect(gapWarnings).toHaveLength(1);
    expect(gapWarnings[0][1]).toMatchObject({ matchId: 'demo', gapMs: 4000, budgetMs: 3000, seq: 2 });
  });

  it('re-acquires a dropped session lock before the next delivery', async () => {
    let acquireCount = 0;
    const acquireLock = vi.fn(async () => {
      acquireCount += 1;
      const current = acquireCount;
      let pings = 0;
      return {
        async ping() {
          pings += 1;
          return !(current === 1 && pings > 1);
        },
        async release() {},
      };
    });
    let count = 0;
    const simulator = createSimulator({
      intervalMs: 15,
      simulateOnce: async () => {
        count += 1;
        return { seq: count, ball: { created_at: new Date().toISOString() } };
      },
      acquireLock,
      logger: createLogger(),
    });
    activeSimulators.push(simulator);

    simulator.start();
    await waitFor(() => count >= 3);

    expect(acquireCount).toBeGreaterThanOrEqual(2);
    expect(simulator.getState().hasLock).toBe(true);
  });

  it('does not run when disabled', async () => {
    const simulateOnce = vi.fn();
    const simulator = createSimulator({
      enabled: false,
      simulateOnce,
      acquireLock: async () => ({ ping: async () => true, release: async () => {} }),
      logger: createLogger(),
    });
    activeSimulators.push(simulator);

    expect(simulator.start()).toBe(false);
    await delay(40);
    expect(simulateOnce).not.toHaveBeenCalled();
    expect(simulator.getState()).toMatchObject({ running: false, deliveries: 0 });
  });
});
