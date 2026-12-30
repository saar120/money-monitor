import { describe, expect, it } from 'vitest';
import { contextMenuRequest, desktopNotification, parsePreferences } from './shell-input.js';

describe('renderer input', () => {
  it('accepts a context menu and rejects anything Electron could interpret', () => {
    const items = [{ id: 'edit', label: 'Edit' }, { type: 'separator' }];
    expect(contextMenuRequest.safeParse({ items, position: undefined }).success).toBe(true);
    for (const item of [{ role: 'quit' }, { id: 'a', label: 'A', role: 'quit' }, { id: 'a' }]) {
      expect(contextMenuRequest.safeParse({ items: [item] }).success).toBe(false);
    }
  });

  it('lets a notification carry only a known command', () => {
    const base = { title: 'Sync finished', body: '' };
    expect(desktopNotification.safeParse({ ...base, command: 'go:activity' }).success).toBe(true);
    expect(desktopNotification.safeParse({ ...base, command: 'toString' }).success).toBe(false);
  });
});

describe('stored preferences', () => {
  it('reads theme and language and falls back one by one', () => {
    expect(parsePreferences('{"APP_THEME":"dark","APP_LANGUAGE":"xx"}')).toEqual({
      theme: 'dark',
      language: 'system',
    });
  });

  it.each(['', 'null', '[]', '{"APP_THEME'])('survives a damaged config file: %j', (json) => {
    expect(parsePreferences(json)).toEqual({ theme: 'system', language: 'system' });
  });
});
