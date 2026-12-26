import pg from 'pg';

const { Pool } = pg;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function parseDatabaseUrl(databaseUrl) {
  if (typeof databaseUrl !== 'string' || databaseUrl.trim() === '') {
    throw new Error('DATABASE_URL is required for PostgreSQL connections');
  }

  let url;
  try {
    url = new URL(databaseUrl);
  } catch {
    throw new Error('DATABASE_URL is not a valid PostgreSQL connection URL');
  }

  if (!/^postgres(ql)?:$/i.test(url.protocol)) {
    throw new Error('DATABASE_URL must start with postgres:// or postgresql://');
  }

  if (url.port === '6543') {
    throw new Error(
      'DATABASE_URL uses port 6543 (transaction pooling), which is not supported; ' +
        'use the Supabase session pooler or direct PostgreSQL connection',
    );
  }

  return url;
}

function buildSslConfig(config, url) {
  const mode = config.DATABASE_SSL ?? 'auto';
  const ca = config.DATABASE_SSL_CA;

  if (mode === 'disable') return false;
  if (mode === 'require') return { rejectUnauthorized: false };
  if (mode === 'verify') {
    return ca ? { rejectUnauthorized: true, ca } : { rejectUnauthorized: true };
  }

  const isLocal = LOCAL_HOSTS.has(url.hostname.toLowerCase());
  if (isLocal) return false;
  if (ca) return { rejectUnauthorized: true, ca };
  return { rejectUnauthorized: false };
}

export function buildPoolConfig(config) {
  const url = parseDatabaseUrl(config.DATABASE_URL);

  return {
    connectionString: config.DATABASE_URL,
    ssl: buildSslConfig(config, url),
    max: config.DB_POOL_MAX ?? 10,
    idleTimeoutMillis: config.DB_IDLE_TIMEOUT_MS ?? 30_000,
    connectionTimeoutMillis: config.DB_CONNECTION_TIMEOUT_MS ?? 10_000,
    application_name: 'krikbuzz-live',
  };
}

export function describeDatabaseTarget(databaseUrl) {
  try {
    const url = new URL(databaseUrl);
    return `${url.hostname}:${url.port || '5432'}${url.pathname || ''}`;
  } catch {
    return 'unparseable-database-url';
  }
}

export function createPool(config, { PoolImpl = Pool, onError } = {}) {
  const pool = new PoolImpl(buildPoolConfig(config));
  if (typeof onError === 'function' && typeof pool.on === 'function') {
    const existingErrorHandlers =
      typeof pool.listenerCount === 'function' ? pool.listenerCount('error') : 0;
    if (existingErrorHandlers === 0) {
      pool.on('error', onError);
    }
  }
  return pool;
}
