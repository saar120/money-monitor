import type { Page } from '@playwright/test';
import type { App } from '../app.ts';

export function createReactApp(_page: Page, _origin: string): App {
  throw new Error('The React drivers are not written yet');
}
