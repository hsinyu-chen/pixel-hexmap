import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const source = (file: string) => fileURLToPath(new URL(`src/${file}`, import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      { find: /^pixel-hexmap$/, replacement: source('index.ts') },
      { find: 'pixel-hexmap/draw', replacement: source('draw.ts') },
      { find: 'pixel-hexmap/prompt', replacement: source('prompt.ts') },
      { find: 'pixel-hexmap/gestures', replacement: source('gestures.ts') },
      { find: 'pixel-hexmap/random', replacement: source('random/index.ts') },
      { find: 'pixel-hexmap/rooms', replacement: source('rooms/index.ts') },
      { find: 'pixel-hexmap/testing', replacement: source('testing/index.ts') },
      { find: 'pixel-hexmap/worker', replacement: source('worker.ts') },
    ],
  },
  test: {
    include: ['{src,test}/**/*.spec.ts'],
    // Some specs paint dozens of maps, which takes minutes on a computer that is busy with something else: this is only for what never ends.
    testTimeout: 300_000,
    hookTimeout: 300_000,
  },
});
