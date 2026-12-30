import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { it, expect } from 'vitest';
import { CHART_VIEWS } from './image-tools.js';

it('targets existing React chart sections', () => {
  const root = 'desktop-ui/src';
  const markup = readdirSync(root, { recursive: true })
    .filter((file) => file.endsWith('.tsx'))
    .map((file) => readFileSync(join(root, file), 'utf8'))
    .join('\n');
  for (const { selector } of Object.values(CHART_VIEWS))
    expect(markup).toContain(`id="${selector.slice(1)}"`);
});
