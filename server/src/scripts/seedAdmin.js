import { pathToFileURL } from 'node:url';
import { getConfig } from '../config/env.js';
import { createPool } from '../db/pool.js';
import { createSupabaseAdminClient } from '../config/supabase.js';
import { createProfilesRepository } from '../repositories/profiles.repository.js';
import { seedAdmin } from '../services/adminSeed.service.js';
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

  const missing = ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'].filter(
    (key) => !config[key],
  );
  if (missing.length > 0) {
    console.error(
      `Admin seed requires these environment variables: ${missing.join(', ')}`,
    );
    process.exitCode = 1;
    return;
  }

  const logger = createLogger({ level: process.env.LOG_LEVEL || 'info' });
  const pool = createPool(config);
  const adminClient = createSupabaseAdminClient(config);
  const profilesRepo = createProfilesRepository(pool);

  try {
    const result = await seedAdmin({
      adminClient,
      profilesRepo,
      adminEmail: config.ADMIN_EMAIL,
      adminPassword: config.ADMIN_PASSWORD,
      logger,
    });
    console.log(
      redactSecrets(
        `Admin seed complete: email=${result.email} role=${result.role} created=${result.created}`,
        secretValues(config),
      ),
    );
  } catch (error) {
    console.error(
      `Admin seed failed: ${redactSecrets(error?.message || String(error), secretValues(config))}`,
    );
    process.exitCode = 1;
  } finally {
    await pool.end().catch(() => {});
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
