import { describe, expect, it, vi } from 'vitest';
import {
  buildPoolConfig,
  createPool,
  describeDatabaseTarget,
  parseDatabaseUrl,
} from '../../server/src/db/pool.js';
import { withTransaction } from '../../server/src/db/transaction.js';
import { redactSecrets } from '../../server/src/utils/redact.js';

const REMOTE_URL = 'postgresql://postgres.ref:secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres';
const LOCAL_URL = 'postgres://postgres:secret@localhost:5432/krikbuzz';

function baseConfig(overrides = {}) {
  return {
    DATABASE_URL: REMOTE_URL,
    DATABASE_SSL: 'auto',
    DATABASE_SSL_CA: undefined,
    DB_POOL_MAX: 10,
    DB_IDLE_TIMEOUT_MS: 30000,
    DB_CONNECTION_TIMEOUT_MS: 10000,
    ...overrides,
  };
}

describe('database pool configuration', () => {
  it('enables TLS without strict verification for remote hosts in auto mode', () => {
    const config = buildPoolConfig(baseConfig());

    expect(config.connectionString).toBe(REMOTE_URL);
    expect(config.ssl).toEqual({ rejectUnauthorized: false });
    expect(config.max).toBe(10);
    expect(config.idleTimeoutMillis).toBe(30000);
    expect(config.connectionTimeoutMillis).toBe(10000);
    expect(config.application_name).toBe('krikbuzz-live');
  });

  it('disables TLS for localhost in auto mode', () => {
    expect(buildPoolConfig(baseConfig({ DATABASE_URL: LOCAL_URL })).ssl).toBe(false);
  });

  it('honours explicit SSL modes and a custom CA', () => {
    expect(buildPoolConfig(baseConfig({ DATABASE_SSL: 'disable' })).ssl).toBe(false);
    expect(buildPoolConfig(baseConfig({ DATABASE_SSL: 'require' })).ssl).toEqual({
      rejectUnauthorized: false,
    });
    expect(buildPoolConfig(baseConfig({ DATABASE_SSL: 'verify' })).ssl).toEqual({
      rejectUnauthorized: true,
    });
    expect(
      buildPoolConfig(baseConfig({ DATABASE_SSL: 'verify', DATABASE_SSL_CA: 'PEM-CERT' })).ssl,
    ).toEqual({ rejectUnauthorized: true, ca: 'PEM-CERT' });
    expect(buildPoolConfig(baseConfig({ DATABASE_SSL_CA: 'PEM-CERT' })).ssl).toEqual({
      rejectUnauthorized: true,
      ca: 'PEM-CERT',
    });
  });

  it('rejects missing, malformed and transaction-pooling database URLs in code', () => {
    expect(() => parseDatabaseUrl('')).toThrow(/required/);
    expect(() => parseDatabaseUrl('http://example.com')).toThrow(/postgres/);
    expect(() => parseDatabaseUrl('not a url')).toThrow(/valid PostgreSQL/);
    expect(() =>
      parseDatabaseUrl(
        'postgresql://postgres.ref:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
      ),
    ).toThrow(/6543/);
    expect(() =>
      buildPoolConfig(
        baseConfig({
          DATABASE_URL:
            'postgresql://postgres.ref:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
        }),
      ),
    ).toThrow(/6543/);
  });

  it('registers the pool error handler once and avoids duplicate handlers', () => {
    const handlers = [];
    const FakePool = function FakePool() {
      this.on = vi.fn((event, handler) => {
        if (event === 'error') handlers.push(handler);
      });
      this.listenerCount = vi.fn((event) => (event === 'error' ? handlers.length : 0));
    };
    const onError = vi.fn();
    createPool(baseConfig(), { PoolImpl: FakePool, onError });
    expect(handlers).toEqual([onError]);

    handlers.length = 0;
    const alreadyHandled = new FakePool();
    alreadyHandled.listenerCount = vi.fn(() => 1);
    function AlreadyHandledPool() {
      return alreadyHandled;
    }
    const second = createPool(baseConfig(), { PoolImpl: AlreadyHandledPool, onError });
    expect(second.on).not.toHaveBeenCalled();
  });

  it('creates a pool from the built configuration without leaking credentials in target descriptions', () => {
    const PoolImpl = vi.fn(function FakePool(config) {
      this.config = config;
    });
    createPool(baseConfig(), { PoolImpl });

    expect(PoolImpl).toHaveBeenCalledTimes(1);
    expect(PoolImpl.mock.calls[0][0].connectionString).toBe(REMOTE_URL);

    const target = describeDatabaseTarget(REMOTE_URL);
    expect(target).toBe('aws-0-ap-south-1.pooler.supabase.com:5432/postgres');
    expect(target).not.toContain('secret');
    expect(describeDatabaseTarget('not-a-url')).toBe('unparseable-database-url');
  });
});

describe('withTransaction', () => {
  function createFakePool(queryImpl) {
    const state = { queries: [], released: 0 };
    const client = {
      query: vi.fn(async (sql) => {
        state.queries.push(sql);
        if (queryImpl) return queryImpl(sql);
        return { rows: [] };
      }),
      release: vi.fn(() => {
        state.released += 1;
      }),
    };
    return {
      state,
      client,
      pool: { connect: vi.fn(async () => client) },
    };
  }

  it('commits successful work and always releases the client', async () => {
    const { pool, state, client } = createFakePool();
    const result = await withTransaction(pool, async (tx) => {
      await tx.query('insert into t values ($1)', [1]);
      return 'ok';
    });

    expect(result).toBe('ok');
    expect(state.queries).toEqual(['BEGIN', 'insert into t values ($1)', 'COMMIT']);
    expect(client.release).toHaveBeenCalledTimes(1);
    expect(state.released).toBe(1);
  });

  it('rolls back failures, releases the client and preserves the original error', async () => {
    const { pool, state, client } = createFakePool((sql) => {
      if (sql === 'ROLLBACK') throw new Error('rollback failed');
      return { rows: [] };
    });

    await expect(
      withTransaction(pool, async (tx) => {
        await tx.query('insert into t values ($1)', [1]);
        throw new Error('business failure');
      }),
    ).rejects.toThrow('business failure');

    expect(state.queries).toEqual(['BEGIN', 'insert into t values ($1)', 'ROLLBACK']);
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  it('releases the client when BEGIN itself fails', async () => {
    const { pool, client } = createFakePool((sql) => {
      if (sql === 'BEGIN') throw new Error('cannot begin');
      return { rows: [] };
    });

    await expect(withTransaction(pool, async () => 'never')).rejects.toThrow('cannot begin');
    expect(client.release).toHaveBeenCalledTimes(1);
  });
});

describe('redactSecrets', () => {
  it('redacts raw and URL-encoded secret values', () => {
    const output = redactSecrets(
      'failed for p@ss/word and p%40ss%2Fword in postgres://user:p@ss/word@host/db',
      ['p@ss/word'],
    );

    expect(output).not.toContain('p@ss/word');
    expect(output).not.toContain('p%40ss%2Fword');
    expect(output).toContain('[redacted]');
  });

  it('ignores empty or very short secrets', () => {
    expect(redactSecrets('abc', ['', 'a', null])).toBe('abc');
  });
});
