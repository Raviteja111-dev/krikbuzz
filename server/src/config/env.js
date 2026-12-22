import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_ENV_PATH = path.resolve(__dirname, '../../../.env');

const optionalString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const optionalUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().url().optional(),
);

const booleanString = (defaultValue) =>
  z.preprocess((value) => {
    if (value === undefined || value === null || value === '') return defaultValue;
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (['true', '1', 'yes', 'on'].includes(normalized)) return true;
      if (['false', '0', 'no', 'off'].includes(normalized)) return false;
    }
    return value;
  }, z.boolean());

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CLIENT_ORIGIN: optionalUrl,
  DATABASE_URL: optionalString,
  SUPABASE_URL: optionalUrl,
  SUPABASE_ANON_KEY: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  GROQ_API_KEY: optionalString,
  GROQ_MODERATION_MODEL: z.string().min(1).default('meta-llama/llama-guard-4-12b'),
  GEMINI_API_KEY: optionalString,
  GEMINI_COMMENTARY_MODEL: z.string().min(1).default('gemini-2.5-flash'),
  GEMINI_ASK_MODEL: z.string().min(1).default('gemini-2.5-flash'),
  ADMIN_EMAIL: optionalString,
  ADMIN_PASSWORD: optionalString,
  SIMULATOR_ENABLED: booleanString(true),
  SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(500).max(3000).default(2500),
  AI_COMMENTARY_ENABLED: booleanString(true),
  AI_MODERATION_ENABLED: booleanString(true),
  REDIS_URL: optionalString,
});

export function parseEnv(raw = process.env) {
  const result = envSchema.safeParse(raw);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return Object.freeze(result.data);
}

let cachedConfig = null;

export function getConfig({ reload = false } = {}) {
  if (!cachedConfig || reload) {
    dotenv.config({ path: ROOT_ENV_PATH });
    cachedConfig = parseEnv(process.env);
  }
  return cachedConfig;
}
