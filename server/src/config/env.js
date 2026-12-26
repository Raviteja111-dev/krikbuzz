import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_ENV_PATH = path.resolve(__dirname, '../../../.env');

const blankToUndefined = (value) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const optionalString = z.preprocess(blankToUndefined, z.string().min(1).optional());

const optionalUrl = z.preprocess(blankToUndefined, z.string().url().optional());

const optionalPostgresUrl = z.preprocess(
  blankToUndefined,
  z
    .string()
    .min(1)
    .refine((value) => /^postgres(ql)?:\/\//i.test(value), {
      message: 'must start with postgres:// or postgresql://',
    })
    .refine(
      (value) => {
        try {
          const url = new URL(value);
          return url.port !== '6543';
        } catch {
          return false;
        }
      },
      {
        message:
          'port 6543 is transaction pooling, which is not supported; use the Supabase session pooler or direct PostgreSQL connection',
      },
    )
    .optional(),
);

const optionalRedisUrl = z.preprocess(
  blankToUndefined,
  z
    .string()
    .min(1)
    .refine(
      (value) => {
        if (!/^rediss?:\/\//i.test(value)) return false;
        try {
          const url = new URL(value);
          return Boolean(url.hostname);
        } catch {
          return false;
        }
      },
      { message: 'must be a redis:// or rediss:// URL' },
    )
    .optional(),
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
  DATABASE_URL: optionalPostgresUrl,
  DATABASE_SSL: z.enum(['auto', 'require', 'verify', 'disable']).default('auto'),
  DATABASE_SSL_CA: optionalString,
  DB_POOL_MAX: z.coerce.number().int().min(1).max(50).default(10),
  DB_IDLE_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600000).default(30000),
  DB_CONNECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(10000),
  SUPABASE_URL: optionalUrl,
  SUPABASE_ANON_KEY: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
  GROQ_API_KEY: optionalString,
  GROQ_MODERATION_MODEL: z.string().min(1).default('openai/gpt-oss-20b'),
  GEMINI_API_KEY: optionalString,
  GEMINI_COMMENTARY_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
  GEMINI_ASK_MODEL: z.string().min(1).default('gemini-3.5-flash-lite'),
  ADMIN_EMAIL: optionalString,
  ADMIN_PASSWORD: optionalString,
  SIMULATOR_ENABLED: booleanString(true),
  SIMULATOR_INTERVAL_MS: z.coerce.number().int().min(500).max(3000).default(2500),
  AI_COMMENTARY_ENABLED: booleanString(true),
  AI_MODERATION_ENABLED: booleanString(true),
  REDIS_URL: optionalRedisUrl,
  CRICKET_API_KEY: optionalString,
  CRICKET_API_BASE_URL: optionalUrl.default('https://api.cricapi.com/v1'),
  CRICKET_API_ENABLED: booleanString(false),
  CRICKET_API_POLL_INTERVAL_MS: z.coerce.number().int().min(60_000).max(86_400_000).default(3_600_000),
  CRICKET_API_DAILY_LIMIT: z.coerce.number().int().min(1).max(100_000).default(100),
  OPENCRICKET_API_KEY: optionalString,
  OPENCRICKET_API_BASE_URL: optionalUrl.default('https://opencricketapi.com/v1'),
});

export const REQUIRED_RUNTIME_VARS = [
  'DATABASE_URL',
  'SUPABASE_URL',
  'SUPABASE_ANON_KEY',
  'SUPABASE_SERVICE_ROLE_KEY',
];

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

export function assertRuntimeConfig(config) {
  const missing = REQUIRED_RUNTIME_VARS.filter((key) => !config[key]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}. ` +
        'Configure the Supabase session pooler or direct PostgreSQL connection and Supabase Auth keys.',
    );
  }
  return config;
}

let cachedConfig = null;

export function getConfig({ reload = false } = {}) {
  if (!cachedConfig || reload) {
    dotenv.config({ path: ROOT_ENV_PATH });
    cachedConfig = parseEnv(process.env);
  }
  return cachedConfig;
}
