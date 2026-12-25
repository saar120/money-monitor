import type { Page } from '@playwright/test';
import type { CategoriesDriver } from '../contract/categories.ts';
import type { ShellDriver } from '../contract/shell.ts';

export function vueCategories(_page: Page, shell: ShellDriver): CategoriesDriver {
  return {
    open: () => shell.visit('/categories'),
  };
}
