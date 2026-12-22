import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { executeSql } from './execute.js';
import { withTransaction } from './transaction.js';
import { logger as defaultLogger } from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_MIGRATIONS_DIR = path.resolve(__dirname, '../../../database/migrations');

export async function runMigrations({
  pool,
  migrationsDir = DEFAULT_MIGRATIONS_DIR,
  logger = defaultLogger,
} = {}) {
  if (!pool) throw new Error('runMigrations requires a database pool');

  await pool.query(`
    create table if not exists schema_migrations (
      name text primary key,
      applied_at timestamptz not null default now()
    )
  `);

  const files = (await fs.readdir(migrationsDir))
    .filter((file) => file.endsWith('.sql'))
    .sort();

  const appliedResult = await pool.query('select name from schema_migrations');
  const applied = new Set(appliedResult.rows.map((row) => row.name));
  const newlyApplied = [];

  for (const file of files) {
    if (applied.has(file)) continue;

    const sql = await fs.readFile(path.join(migrationsDir, file), 'utf8');

    await withTransaction(pool, async (client) => {
      await executeSql(client, sql);
      await client.query('insert into schema_migrations (name) values ($1)', [file]);
    });

    newlyApplied.push(file);
    logger.info('Applied migration', { migration: file });
  }

  return newlyApplied;
}
