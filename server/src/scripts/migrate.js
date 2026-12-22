import { pathToFileURL } from 'node:url';
import { getConfig } from '../config/env.js';
import { createPool } from '../db/pool.js';
import { runMigrations } from '../db/migrate.js';
import { createLogger } from '../utils/logger.js';
import { redactSecrets } from '../utils/redact.js';

function secretValues(config) {
  return [
    config?.DATABASE_URL,
    config?.SUPABASE_SERVICE_ROLE_KEY,
    config?.SUPABASE_ANON_KEY,
    config?.ADMIN_PASSWORD,
  ].filter(Boolean);
}

function processSecretValues() {
  return [
    process.env.DATABASE_URL,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    process.env.SUPABASE_ANON_KEY,
    process.env.ADMIN_PASSWORD,
  ].filter(Boolean);
}

async function main() {
  let config;
  try {
    config = getConfig();
  } catch (error) {
    console.error(redactSecrets(error.message, processSecretValues()));
    process.exitCode = 1;
    return;
  }

  if (!config.DATABASE_URL) {
    console.error('DATABASE_URL is required to run migrations.');
    process.exitCode = 1;
    return;
  }

  const logger = createLogger({ level: process.env.LOG_LEVEL || 'info' });
  const pool = createPool(config);

  try {
    const applied = await runMigrations({ pool, logger });
    console.log(
      applied.length > 0
        ? `Applied migrations: ${applied.join(', ')}`
        : 'Database schema is already up to date.',
    );
  } catch (error) {
    console.error(
      `Migration failed: ${redactSecrets(error?.message || String(error), secretValues(config))}`,
    );
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
