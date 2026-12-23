import { describe, expect, it, vi } from 'vitest';
import {
  SIMULATOR_LOCK_KEY,
  acquirePgSessionLock,
  simulatorLockKeyFor,
} from '../../server/src/db/advisoryLock.js';

function createFakePool(responses) {
  const calls = [];
  const client = {
    query: vi.fn(async (text, params) => {
      calls.push({ text, params });
      if (typeof responses === 'function') return responses(text, params, calls.length);
      return responses.shift();
    }),
    release: vi.fn(),
  };
  return {
    client,
    calls,
    pool: {
      connect: vi.fn(async () => client),
    },
  };
}

describe('PostgreSQL session advisory lock', () => {
  it('acquires, pings and releases a session-level lock idempotently', async () => {
    const { pool, client } = createFakePool([
      { rows: [{ acquired: true }] },
      { rows: [{ '?column?': 1 }] },
      { rows: [{ pg_advisory_unlock: true }] },
    ]);

    const lock = await acquirePgSessionLock(pool, SIMULATOR_LOCK_KEY);
    expect(lock).not.toBeNull();
    expect(await lock.ping()).toBe(true);

    await lock.release();
    await lock.release();

    expect(client.query).toHaveBeenNthCalledWith(1, 'select pg_try_advisory_lock($1) as acquired', [
      SIMULATOR_LOCK_KEY,
    ]);
    expect(client.query).toHaveBeenNthCalledWith(2, 'select 1');
    expect(client.query).toHaveBeenNthCalledWith(3, 'select pg_advisory_unlock($1)', [
      SIMULATOR_LOCK_KEY,
    ]);
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('returns null and releases the client when another instance holds the lock', async () => {
    const { pool, client } = createFakePool([{ rows: [{ acquired: false }] }]);

    const lock = await acquirePgSessionLock(pool, SIMULATOR_LOCK_KEY);

    expect(lock).toBeNull();
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('releases the client and rethrows when lock acquisition query fails', async () => {
    const { pool, client } = createFakePool(() => {
      throw new Error('connection lost');
    });

    await expect(acquirePgSessionLock(pool, SIMULATOR_LOCK_KEY)).rejects.toThrow(
      'connection lost',
    );
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('reports a dead session from ping and still releases the client', async () => {
    let call = 0;
    const { pool, client } = createFakePool(() => {
      call += 1;
      if (call === 2) throw new Error('connection terminated');
      if (call === 3) throw new Error('connection terminated');
      return { rows: [{ acquired: true }] };
    });

    const lock = await acquirePgSessionLock(pool, SIMULATOR_LOCK_KEY);
    expect(await lock.ping()).toBe(false);
    await lock.release();

    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('uses a stable per-match lock key in the signed 32-bit range', () => {
    expect(Number.isSafeInteger(SIMULATOR_LOCK_KEY)).toBe(true);
    expect(SIMULATOR_LOCK_KEY).toBeGreaterThan(0);
    expect(SIMULATOR_LOCK_KEY).toBeLessThan(2 ** 31);

    expect(simulatorLockKeyFor('demo')).toBe(SIMULATOR_LOCK_KEY);
    const liveKey = simulatorLockKeyFor('live-2');
    const completedKey = simulatorLockKeyFor('completed-1');
    expect(liveKey).toBe(simulatorLockKeyFor('live-2'));
    expect(new Set([SIMULATOR_LOCK_KEY, liveKey, completedKey]).size).toBe(3);
    for (const key of [liveKey, completedKey]) {
      expect(Number.isSafeInteger(key)).toBe(true);
      expect(key).toBeGreaterThan(0);
      expect(key).toBeLessThan(2 ** 31);
    }
  });
});
