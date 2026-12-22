import { createClient } from '@supabase/supabase-js';

const SERVER_AUTH_OPTIONS = Object.freeze({
  autoRefreshToken: false,
  persistSession: false,
  detectSessionInUrl: false,
});

export function createSupabaseAdminClient(config) {
  if (!config?.SUPABASE_URL || !config?.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error(
      'Supabase admin client requires SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY',
    );
  }

  return createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { ...SERVER_AUTH_OPTIONS },
  });
}

export function createSupabaseAuthClient(config) {
  if (!config?.SUPABASE_URL || !config?.SUPABASE_ANON_KEY) {
    throw new Error('Supabase auth client requires SUPABASE_URL and SUPABASE_ANON_KEY');
  }

  return createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY, {
    auth: { ...SERVER_AUTH_OPTIONS },
  });
}
