import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { executeSql } from './execute.js';
import { withTransaction } from './transaction.js';
import { seedGeneratedMatches } from './seedMatches.js';
import { logger as defaultLogger } from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_SEED_PATH = path.resolve(__dirname, '../../../database/seed.sql');

export async function runSeed({
  pool,
  seedPath = DEFAULT_SEED_PATH,
  logger = defaultLogger,
} = {}) {
  if (!pool) throw new Error('runSeed requires a database pool');

  const sql = await fs.readFile(seedPath, 'utf8');

  await withTransaction(pool, async (client) => {
    await executeSql(client, sql);
    await seedGeneratedMatches({ client, logger });
  });

  logger.info('Applied demo seed', { seed: path.basename(seedPath) });
}
