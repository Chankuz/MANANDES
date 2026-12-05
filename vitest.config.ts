import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/e2e/**', 'node_modules/**'],
    environment: 'node',
    // Several agents share one laptop; heavy sweep tests (all tools × all rooms) can exceed 5 s under load.
    testTimeout: 30_000,
  },
});
