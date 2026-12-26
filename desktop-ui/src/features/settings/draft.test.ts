import { describe, expect, it } from 'vitest';
import { changedFields } from './draft';
describe('settings draft', () => {
  it('drops reverted inputs without resending numeric defaults or masked keys', () => {
    const saved = { AI_MAX_TURNS: 8, ANTHROPIC_API_KEY: '****1234', SCRAPE_SHOW_BROWSER: true };
    const previous = {
      AI_MAX_TURNS: '11',
      ANTHROPIC_API_KEY: 'temporary',
      SCRAPE_SHOW_BROWSER: false,
    };
    expect(
      changedFields(saved, previous, { AI_MAX_TURNS: '8', ANTHROPIC_API_KEY: '****1234' }),
    ).toEqual({ SCRAPE_SHOW_BROWSER: false });
  });
  it('keeps explicit removal and changes from other sections', () => {
    expect(
      changedFields(
        { TELEGRAM_BOT_TOKEN: '****abcd' },
        { AI_MAX_TURNS: '10' },
        { TELEGRAM_BOT_TOKEN: '' },
      ),
    ).toEqual({ AI_MAX_TURNS: '10', TELEGRAM_BOT_TOKEN: '' });
  });
});
