import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    // Some specs paint dozens of maps, which takes a slow machine many seconds.
    testTimeout: 60_000,
  },
});
