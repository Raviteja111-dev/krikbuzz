import { defineConfig } from 'vitest/config';

export default defineConfig({
  esbuild: {
    jsx: 'automatic',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.{js,jsx}'],
    testTimeout: 15000,
    hookTimeout: 15000,
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      reportsDirectory: 'coverage',
      include: ['server/src/**/*.js', 'client/src/**/*.{js,jsx}'],
      exclude: ['server/src/server.js', '**/*.test.*'],
    },
  },
});
