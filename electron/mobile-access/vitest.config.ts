import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // An Electron build leaves compiled .js files beside the sources. Always test the sources.
    alias: [{ find: /^(\.{1,2}\/.*)\.js$/, replacement: '$1.ts' }],
  },
  test: {
    environment: 'node',
    include: ['electron/**/*.test.ts'],
  },
});
