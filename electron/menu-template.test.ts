import type { ContextMenuParams, MenuItemConstructorOptions } from 'electron';
import { describe, expect, it, vi } from 'vitest';
import { menuLabels } from './menu-labels.js';
import { applicationMenu, textMenu } from './menu-template.js';

type Item = MenuItemConstructorOptions;
const labels = menuLabels('en', 'en-US');
const flatten = (items: Item[]): Item[] =>
  items.flatMap((item) => [
    item,
    ...(Array.isArray(item.submenu) ? flatten(item.submenu as Item[]) : []),
  ]);

function menu(platform: NodeJS.Platform, options: { appCommands?: boolean } = {}) {
  const send = vi.fn();
  const items = flatten(
    applicationMenu({
      platform,
      isPackaged: true,
      appCommands: options.appCommands ?? true,
      labels,
      send,
    }),
  );
  const click = (label: string) =>
    items
      .find((item) => item.label === label && item.click)
      ?.click?.({} as never, undefined, {} as never);
  return { items, send, click };
}

describe('application menu', () => {
  it('sends typed commands', () => {
    const { send, click } = menu('win32');
    for (const label of [labels.settings, labels['net-worth'], labels.syncAccounts]) click(label);
    expect(send.mock.calls).toEqual([['settings'], ['go:net-worth'], ['sync-accounts']]);
  });

  it.each(['darwin', 'win32', 'linux'] as const)('has no duplicate shortcut on %s', (platform) => {
    const used = menu(platform).items.flatMap((item) => item.accelerator ?? []);
    expect(new Set(used).size).toBe(used.length);
    expect(used).toContain('CmdOrCtrl+,');
    expect(used).toContain('CmdOrCtrl+9');
  });

  it('uses the history shortcuts of each system', () => {
    const history = (platform: NodeJS.Platform) =>
      menu(platform)
        .items.filter((item) => item.label === labels.back || item.label === labels.forward)
        .map((item) => item.accelerator);
    expect(history('win32')).toEqual(['Alt+Left', 'Alt+Right']);
    expect(history('darwin')).toEqual(['Cmd+[', 'Cmd+]']); // Option+arrows moves by word
  });

  it('gives a bank sync no shortcut that could start it by accident', () => {
    const sync = menu('win32').items.find((item) => item.label === labels.syncAccounts);
    expect(sync?.accelerator).toBeUndefined();
  });

  it('offers the Vue UI only the command it handles', () => {
    const { items } = menu('win32', { appCommands: false });
    expect(items.filter((item) => item.click).map((item) => item.label)).toEqual([labels.settings]);
  });

  it('labels every item, so no English default leaks into the Hebrew menu', () => {
    for (const platform of ['darwin', 'win32'] as const) {
      const unlabelled = menu(platform).items.filter(
        (item) => item.type !== 'separator' && !item.label,
      );
      expect(unlabelled).toEqual([]);
    }
    expect(menuLabels('system', 'he-IL').settings).toBe('הגדרות…');
    expect(menuLabels('en', 'he-IL').settings).toBe('Settings…');
  });
});

describe('text menu', () => {
  const editFlags = {
    canCut: true,
    canCopy: true,
    canPaste: false,
  } as ContextMenuParams['editFlags'];
  const params = {
    isEditable: true,
    selectionText: '',
    editFlags,
    misspelledWord: '',
    dictionarySuggestions: [] as string[],
  };
  const actions = { replace: vi.fn(), learn: vi.fn() };

  it('lists spelling suggestions first and applies the chosen one', () => {
    const items = textMenu(
      { ...params, misspelledWord: 'grocries', dictionarySuggestions: ['groceries'] },
      labels,
      actions,
    );
    expect(items.slice(0, 2).map((item) => item.label)).toEqual([
      'groceries',
      labels.addToDictionary,
    ]);
    items[0].click?.({} as never, undefined, {} as never);
    expect(actions.replace).toHaveBeenCalledWith('groceries');
    expect(items.find((item) => item.role === 'paste')?.enabled).toBe(false);
  });

  it('offers Copy for selected text and nothing on an empty page area', () => {
    const page = { ...params, isEditable: false };
    expect(textMenu({ ...page, selectionText: '₪ 120' }, labels, actions)).toHaveLength(1);
    expect(textMenu(page, labels, actions)).toEqual([]);
  });
});
