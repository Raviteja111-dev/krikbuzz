import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSimulatorManager } from '../../server/src/services/simulatorManager.js';
import { simulatorLockKeyFor } from '../../server/src/db/advisoryLock.js';

const silentLogger = { debug() {}, info() {}, warn() {}, error() {} };
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, timeoutMs = 2000) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (predicate()) return;
    await delay(5);
  }
  throw new Error('Timed out waiting for condition');
}

function createLockFactory() {
  const held = new Map();
  const acquiredKeys = [];
  const acquireLock = vi.fn(async (matchId) => {
    const key = simulatorLockKeyFor(matchId);
    if (held.has(key)) return null;
    held.set(key, matchId);
    acquiredKeys.push(key);
    let released = false;
    return {
      async ping() {
        return true;
      },
      async release() {
        if (released) return;
        released = true;
        held.delete(key);
      },
    };
  });
  return { acquireLock, acquiredKeys, held };
}

const activeManagers = [];

afterEach(async () => {
  while (activeManagers.length > 0) {
    await activeManagers.pop().stop();
  }
});

describe('simulator manager', () => {
  it('starts one simulator per live match with distinct lock keys and skips non-live matches', async () => {
    const matches = [
      { id: 'demo', current_status: 'live' },
      { id: 'live-2', current_status: 'live' },
      { id: 'upcoming-1', current_status: 'upcoming' },
      { id: 'completed-1', current_status: 'completed' },
    ];
    const matchesRepository = { listMatches: vi.fn(async () => matches) };
    const simulatedMatchIds = [];
    const simulationService = {
      simulateOnce: vi.fn(async (matchId) => {
        simulatedMatchIds.push(matchId);
        return { seq: 1, ball: { created_at: new Date().toISOString() } };
      }),
    };
    const locks = createLockFactory();
    const manager = createSimulatorManager({
      matchesRepository,
      simulationService,
      acquireLock: locks.acquireLock,
      intervalMs: 15,
      poolMax: 10,
      logger: silentLogger,
    });
    activeManagers.push(manager);

    const result = await manager.start();

    expect(result).toMatchObject({ started: 2, matchIds: ['demo', 'live-2'], skipped: 0 });
    await waitFor(
      () => simulatedMatchIds.includes('demo') && simulatedMatchIds.includes('live-2'),
    );
    expect(simulatedMatchIds).not.toContain('upcoming-1');
    expect(simulatedMatchIds).not.toContain('completed-1');

    const state = manager.getState();
    expect(state.running).toBe(true);
    expect(state.simulators.map((item) => item.matchId).sort()).toEqual(['demo', 'live-2']);
    expect(simulationService.simulateOnce).toHaveBeenCalled();
    const demoKey = simulatorLockKeyFor('demo');
    const liveKey = simulatorLockKeyFor('live-2');
    expect(demoKey).not.toBe(liveKey);
    expect(locks.acquiredKeys).toEqual(expect.arrayContaining([demoKey, liveKey]));
    expect(new Set(locks.acquiredKeys).size).toBe(2);

    await manager.stop();
    expect(locks.held.size).toBe(0);
    expect(manager.getState()).toMatchObject({ running: false });
  });

  it('caps concurrent simulators below the database pool size and reports skipped live matches', async () => {
    const matches = [
      { id: 'demo', current_status: 'live' },
      { id: 'live-2', current_status: 'live' },
      { id: 'live-3', current_status: 'live' },
    ];
    const simulationService = { simulateOnce: vi.fn(async () => ({ seq: 1 })) };
    const locks = createLockFactory();
    const manager = createSimulatorManager({
      matchesRepository: { listMatches: async () => matches },
      simulationService,
      acquireLock: locks.acquireLock,
      intervalMs: 1000,
      poolMax: 3,
      logger: silentLogger,
    });
    activeManagers.push(manager);

    const result = await manager.start();

    expect(manager.getState().limit).toBe(1);
    expect(result).toMatchObject({ started: 1, matchIds: ['demo'], skipped: 2 });
    expect(manager.getState().simulators).toHaveLength(1);
    await waitFor(() => locks.acquiredKeys.length === 1);
    expect(locks.acquiredKeys).toHaveLength(1);
    await manager.stop();
    expect(locks.held.size).toBe(0);
  });

  it('does not start any simulators when disabled', async () => {
    const matchesRepository = { listMatches: vi.fn(async () => [{ id: 'demo', current_status: 'live' }]) };
    const manager = createSimulatorManager({
      matchesRepository,
      simulationService: { simulateOnce: vi.fn() },
      acquireLock: vi.fn(),
      enabled: false,
      logger: silentLogger,
    });
    activeManagers.push(manager);

    expect(await manager.start()).toMatchObject({ started: 0, matchIds: [] });
    expect(matchesRepository.listMatches).not.toHaveBeenCalled();
  });
});
