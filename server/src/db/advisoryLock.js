export const SIMULATOR_LOCK_KEY = 1263750451;

export function simulatorLockKeyFor(matchId) {
  if (matchId === 'demo') return SIMULATOR_LOCK_KEY;
  const value = String(matchId ?? '');
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const maxKey = 2 ** 31 - 2;
  const key = ((hash >>> 0) % maxKey) + 1;
  return key === SIMULATOR_LOCK_KEY ? key + 1 : key;
}

export async function acquirePgSessionLock(pool, key = SIMULATOR_LOCK_KEY) {
  const client = await pool.connect();
  let locked = false;

  try {
    const result = await client.query('select pg_try_advisory_lock($1) as acquired', [key]);
    locked = Boolean(result.rows[0]?.acquired);
  } catch (error) {
    client.release();
    throw error;
  }

  if (!locked) {
    client.release();
    return null;
  }

  let released = false;

  return {
    async ping() {
      try {
        await client.query('select 1');
        return true;
      } catch {
        return false;
      }
    },
    async release() {
      if (released) return;
      released = true;
      try {
        await client.query('select pg_advisory_unlock($1)', [key]);
      } catch {
        // The session may already be gone; PostgreSQL releases session locks on disconnect.
      } finally {
        try {
          client.release();
        } catch {
          // Ignore release errors during shutdown or after a dropped connection.
        }
      }
    },
  };
}
