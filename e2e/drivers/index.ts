import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import type { App } from './app.ts';
import { createReactApp } from './react/index.ts';
import { createVueApp } from './vue/index.ts';

interface Ui {
  /** The production build under test. */
  dir: string;
  create(page: Page, origin: string): App;
}

export const uis = {
  vue: { dir: build('../../dashboard/dist'), create: createVueApp },
  // Several people working in one checkout can each test a build of their own.
  react: {
    dir: process.env.E2E_REACT_DIR ?? build('../../desktop-ui/dist'),
    create: createReactApp,
  },
} satisfies Record<string, Ui>;

export type UiName = keyof typeof uis;

function build(path: string) {
  return fileURLToPath(new URL(path, import.meta.url));
}
