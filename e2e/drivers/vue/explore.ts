import type { Page } from '@playwright/test';
import type { ExploreDriver } from '../contract/explore.ts';
import type { ShellDriver } from '../contract/shell.ts';

export function vueExplore(_page: Page, shell: ShellDriver): ExploreDriver {
  return {
    open: () => shell.visit('/explore'),
  };
}
