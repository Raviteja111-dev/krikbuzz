import { describe, expect, it } from 'vitest';
import {
  assertRuntimeConfig,
  parseEnv,
  REQUIRED_RUNTIME_VARS,
} from '../../server/src/config/env.js';

describe('parseEnv', () => {
  it('applies Phase 1 defaults including the 2500 ms simulator interval', () => {
    const config = parseEnv({});

    expect(config.NODE_ENV).toBe('development');
    expect(config.PORT).toBe(3000);
    expect(config.SIMULATOR_ENABLED).toBe(true);
    expect(config.SIMULATOR_INTERVAL_MS).toBe(2500);
    expect(config.AI_COMMENTARY_ENABLED).toBe(true);
    expect(config.AI_MODERATION_ENABLED).toBe(true);
    expect(config.CLIENT_ORIGIN).toBeUndefined();
  });

  it('coerces valid overrides from environment strings and blanks optional values', () => {
    const config = parseEnv({
      NODE_ENV: 'production',
      PORT: '4123',
      SIMULATOR_ENABLED: 'false',
      SIMULATOR_INTERVAL_MS: '2000',
      AI_COMMENTARY_ENABLED: 'off',
      AI_MODERATION_ENABLED: '0',
      GROQ_API_KEY: '   ',
      SUPABASE_URL: '',
      REDIS_URL: '',
    });

    expect(config.NODE_ENV).toBe('production');
    expect(config.PORT).toBe(4123);
    expect(config.SIMULATOR_ENABLED).toBe(false);
    expect(config.SIMULATOR_INTERVAL_MS).toBe(2000);
    expect(config.AI_COMMENTARY_ENABLED).toBe(false);
    expect(config.AI_MODERATION_ENABLED).toBe(false);
    expect(config.GROQ_API_KEY).toBeUndefined();
    expect(config.SUPABASE_URL).toBeUndefined();
    expect(config.REDIS_URL).toBeUndefined();
  });

  it('rejects an invalid PORT', () => {
    expect(() => parseEnv({ PORT: '70000' })).toThrow(/PORT/);
    expect(() => parseEnv({ PORT: 'not-a-number' })).toThrow(/PORT/);
  });

  it('rejects a simulator interval above the 3 second ceiling', () => {
    expect(() => parseEnv({ SIMULATOR_INTERVAL_MS: '3500' })).toThrow(/SIMULATOR_INTERVAL_MS/);
    expect(() => parseEnv({ SIMULATOR_INTERVAL_MS: '100' })).toThrow(/SIMULATOR_INTERVAL_MS/);
  });

  it('rejects a malformed Supabase URL', () => {
    expect(() => parseEnv({ SUPABASE_URL: 'not-a-url' })).toThrow(/SUPABASE_URL/);
  });

  it('accepts redis URLs and rejects shell commands pasted into REDIS_URL', () => {
    expect(parseEnv({ REDIS_URL: 'redis://localhost:6379' }).REDIS_URL).toBe(
      'redis://localhost:6379',
    );
    expect(parseEnv({ REDIS_URL: 'rediss://default:secret@example.upstash.io:6379' }).REDIS_URL).toBe(
      'rediss://default:secret@example.upstash.io:6379',
    );
    expect(() =>
      parseEnv({ REDIS_URL: 'redis-cli --tls -u redis://default:secret@example.upstash.io:6379' }),
    ).toThrow(/REDIS_URL/);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() => parseEnv({ NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('applies safe external cricket API defaults and ignores the legacy base URL key', () => {
    const config = parseEnv({
      CRICKET_API_KEY: 'server-only-test-key',
      CRICKET_API_BASE: 'https://legacy.invalid',
    });

    expect(config.CRICKET_API_KEY).toBe('server-only-test-key');
    expect(config.CRICKET_API_BASE_URL).toBe('https://api.cricapi.com/v1');
    expect(config.CRICKET_API_ENABLED).toBe(false);
    expect(config.CRICKET_API_POLL_INTERVAL_MS).toBe(3600000);
    expect(config.CRICKET_API_DAILY_LIMIT).toBe(100);
    expect(config.OPENCRICKET_API_KEY).toBeUndefined();
    expect(config.OPENCRICKET_API_BASE_URL).toBe('https://opencricketapi.com/v1');
    expect('CRICKET_API_BASE' in config).toBe(false);
  });

  it('validates external cricket API overrides without allowing a high-frequency quota burn', () => {
    const config = parseEnv({
      CRICKET_API_ENABLED: 'true',
      CRICKET_API_BASE_URL: 'https://cricket.example.test/v1/',
      CRICKET_API_POLL_INTERVAL_MS: '60000',
      CRICKET_API_DAILY_LIMIT: '50',
    });

    expect(config.CRICKET_API_ENABLED).toBe(true);
    expect(config.CRICKET_API_BASE_URL).toBe('https://cricket.example.test/v1/');
    expect(config.CRICKET_API_POLL_INTERVAL_MS).toBe(60000);
    expect(config.CRICKET_API_DAILY_LIMIT).toBe(50);
    expect(() => parseEnv({ CRICKET_API_BASE_URL: 'not-a-url' })).toThrow(/CRICKET_API_BASE_URL/);
    expect(() => parseEnv({ CRICKET_API_POLL_INTERVAL_MS: '59999' })).toThrow(
      /CRICKET_API_POLL_INTERVAL_MS/,
    );
    expect(() => parseEnv({ CRICKET_API_DAILY_LIMIT: '0' })).toThrow(/CRICKET_API_DAILY_LIMIT/);
  });

  it('applies Phase 2 database defaults', () => {
    const config = parseEnv({});

    expect(config.DATABASE_URL).toBeUndefined();
    expect(config.DATABASE_SSL).toBe('auto');
    expect(config.DB_POOL_MAX).toBe(10);
    expect(config.DB_IDLE_TIMEOUT_MS).toBe(30000);
    expect(config.DB_CONNECTION_TIMEOUT_MS).toBe(10000);
    expect(config.SUPABASE_URL).toBeUndefined();
    expect(config.SUPABASE_ANON_KEY).toBeUndefined();
    expect(config.SUPABASE_SERVICE_ROLE_KEY).toBeUndefined();
  });

  it('accepts session-pooler or direct Postgres URLs', () => {
    const pooled = parseEnv({
      DATABASE_URL: 'postgresql://postgres.ref:secret@aws-0-ap-south-1.pooler.supabase.com:5432/postgres',
    });
    const direct = parseEnv({
      DATABASE_URL: 'postgres://postgres:secret@db.ref.supabase.co:5432/postgres?sslmode=require',
    });

    expect(pooled.DATABASE_URL).toContain(':5432/');
    expect(direct.DATABASE_URL).toContain('db.ref.supabase.co');
  });

  it('rejects Supabase transaction pooling on port 6543', () => {
    expect(() =>
      parseEnv({
        DATABASE_URL: 'postgresql://postgres.ref:secret@aws-0-ap-south-1.pooler.supabase.com:6543/postgres',
      }),
    ).toThrow(/6543/);
  });

  it('rejects malformed database URLs and unsupported SSL modes', () => {
    expect(() => parseEnv({ DATABASE_URL: 'mysql://user:pass@localhost/db' })).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ DATABASE_URL: 'not-a-url' })).toThrow(/DATABASE_URL/);
    expect(() => parseEnv({ DATABASE_SSL: 'sometimes' })).toThrow(/DATABASE_SSL/);
  });

  it('assertRuntimeConfig reports every missing runtime variable without leaking values', () => {
    const config = parseEnv({});

    expect(REQUIRED_RUNTIME_VARS).toEqual([
      'DATABASE_URL',
      'SUPABASE_URL',
      'SUPABASE_ANON_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
    ]);
    expect(() => assertRuntimeConfig(config)).toThrow(/DATABASE_URL/);
    expect(() => assertRuntimeConfig(config)).toThrow(/SUPABASE_SERVICE_ROLE_KEY/);
  });

  it('assertRuntimeConfig returns the config when all runtime variables exist', () => {
    const config = parseEnv({
      DATABASE_URL: 'postgresql://postgres:secret@db.ref.supabase.co:5432/postgres',
      SUPABASE_URL: 'https://project-ref.supabase.co',
      SUPABASE_ANON_KEY: 'anon-key-value',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-key-value',
    });

    expect(assertRuntimeConfig(config)).toBe(config);
  });
});
