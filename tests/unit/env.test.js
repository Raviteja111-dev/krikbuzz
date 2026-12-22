import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../server/src/config/env.js';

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

  it('rejects an unknown NODE_ENV', () => {
    expect(() => parseEnv({ NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('does not include removed external cricket API settings', () => {
    const config = parseEnv({ CRICKET_API_KEY: 'should-not-exist', CRICKET_API_BASE: 'https://example.test' });

    expect('CRICKET_API_KEY' in config).toBe(false);
    expect('CRICKET_API_BASE' in config).toBe(false);
  });
});
