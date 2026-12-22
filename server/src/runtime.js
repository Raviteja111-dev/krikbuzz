import { createAuthService } from './services/auth.service.js';
import { createProfilesRepository } from './repositories/profiles.repository.js';
import {
  createSupabaseAdminClient,
  createSupabaseAuthClient,
} from './config/supabase.js';
import { assertRuntimeConfig } from './config/env.js';
import { createPool } from './db/pool.js';
import { logger as defaultLogger } from './utils/logger.js';

export function createRuntime({ config, logger = defaultLogger } = {}) {
  assertRuntimeConfig(config);

  const pool = createPool(config);
  const adminClient = createSupabaseAdminClient(config);
  const authClient = createSupabaseAuthClient(config);
  const profilesRepo = createProfilesRepository(pool);
  const authService = createAuthService({
    profilesRepo,
    adminClient,
    authClient,
    logger,
  });

  return {
    pool,
    adminClient,
    authClient,
    profilesRepo,
    authService,
    async close() {
      await pool.end();
    },
  };
}
