import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const srcDir = fileURLToPath(new URL('../../src/', import.meta.url));

export default defineConfig({
  resolve: {
    // An Electron build leaves compiled .js files beside the sources. Always test the sources.
    alias: [
      { find: /^\.\.\/dist\/(.*)\.js$/, replacement: `${srcDir}$1.ts` },
      { find: /^(\.{1,2}\/.*)\.js$/, replacement: '$1.ts' },
    ],
  },
  test: {
    environment: 'node',
    include: ['electron/**/*.test.ts'],
  },
});
