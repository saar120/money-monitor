import { defineConfig } from 'vitest/config';
import { alias } from './alias.ts';

/** Pure logic only. What people do with the app is tested in `e2e/`. */
export default defineConfig({
  resolve: { alias },
  test: { include: ['src/**/*.test.ts'] },
});
