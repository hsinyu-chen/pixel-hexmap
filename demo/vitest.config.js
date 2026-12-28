import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Some specs paint maps, which takes minutes on a computer that is busy with something else: this is only for what never ends.
    testTimeout: 300_000,
    hookTimeout: 300_000,
  },
});
