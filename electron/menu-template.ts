import type { ContextMenuParams, MenuItemConstructorOptions } from 'electron';
import type { AppCommand, AppDestination } from '../dist/shared/desktop-bridge.js';
import type { MenuLabels } from './menu-labels.js';

type Item = MenuItemConstructorOptions;
const separator: Item = { type: 'separator' };

/** Sidebar order. The position is the shortcut: Cmd/Ctrl+1 opens Home. */
const DESTINATIONS: AppDestination[] = [
  'home',
  'activity',
  'explore',
  'advisor',
  'review',
  'budgets',
  'subscriptions',
  'net-worth',
  'accounts',
];

export function applicationMenu(options: {
  platform: NodeJS.Platform;
  isPackaged: boolean;
  /** Vue only handles `settings`, so the other commands wait for the React UI. */
  appCommands: boolean;
  labels: MenuLabels;
  send(command: AppCommand): void;
}): Item[] {
  const { isPackaged, appCommands, labels, send } = options;
  const isMac = options.platform === 'darwin';
  const command = (label: string, name: AppCommand, accelerator?: string): Item => ({
    label,
    accelerator,
    click: () => send(name),
  });
  const ifCommands = (...items: Item[]) => (appCommands ? items : []);

  const settings = command(labels.settings, 'settings', 'CmdOrCtrl+,');
  // No accelerator: a sync signs in to banks and can send verification codes, so a stray
  // Ctrl+R must not start one.
  const sync = ifCommands(command(labels.syncAccounts, 'sync-accounts'), separator);

  const appMenu: Item = {
    label: 'Money Monitor',
    submenu: [
      { role: 'about', label: labels.about },
      separator,
      settings,
      separator,
      { role: 'services', label: labels.services },
      separator,
      { role: 'hide', label: labels.hide },
      { role: 'hideOthers', label: labels.hideOthers },
      { role: 'unhide', label: labels.showAll },
      separator,
      { role: 'quit', label: labels.quit },
    ],
  };

  const file: Item = {
    label: labels.file,
    submenu: isMac
      ? [...sync, { role: 'close', label: labels.close }]
      : [...sync, settings, separator, { role: 'quit', label: labels.exit }],
  };

  const edit: Item = {
    label: labels.edit,
    submenu: [
      { role: 'undo', label: labels.undo },
      { role: 'redo', label: labels.redo },
      separator,
      { role: 'cut', label: labels.cut },
      { role: 'copy', label: labels.copy },
      { role: 'paste', label: labels.paste },
      { role: 'pasteAndMatchStyle', label: labels.pastePlain },
      { role: 'delete', label: labels.delete },
      { role: 'selectAll', label: labels.selectAll },
      ...ifCommands(separator, command(labels.find, 'find', 'CmdOrCtrl+F')),
    ],
  };

  const developer: Item[] = isPackaged
    ? []
    : [{ role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' }, separator];
  const view: Item = {
    label: labels.view,
    submenu: [
      ...developer,
      { role: 'resetZoom', label: labels.actualSize },
      { role: 'zoomIn', label: labels.zoomIn },
      { role: 'zoomOut', label: labels.zoomOut },
      separator,
      { role: 'togglefullscreen', label: labels.fullScreen },
    ],
  };

  // Alt+arrows is the Windows history shortcut. On macOS, Option+arrows moves by word in text
  // fields, so history uses the Safari and Finder brackets there.
  const go: Item = {
    label: labels.go,
    submenu: [
      command(labels.back, 'back', isMac ? 'Cmd+[' : 'Alt+Left'),
      command(labels.forward, 'forward', isMac ? 'Cmd+]' : 'Alt+Right'),
      separator,
      ...DESTINATIONS.map((name, index) =>
        command(labels[name], `go:${name}`, `CmdOrCtrl+${index + 1}`),
      ),
    ],
  };

  const window: Item = {
    role: 'window',
    label: labels.window,
    submenu: isMac
      ? [
          { role: 'minimize', label: labels.minimize },
          { role: 'zoom', label: labels.zoom },
          separator,
          { role: 'front', label: labels.front },
        ]
      : [
          { role: 'minimize', label: labels.minimize },
          { role: 'close', label: labels.close },
        ],
  };

  const help: Item = {
    role: 'help',
    label: labels.help,
    submenu: [{ role: 'about', label: labels.about }],
  };

  return [
    ...(isMac ? [appMenu] : []),
    file,
    edit,
    view,
    ...ifCommands(go),
    window,
    ...(isMac ? [] : [help]),
  ];
}

/** The menu for text: spelling and editing in fields, Copy on a selection, nothing elsewhere. */
export function textMenu(
  params: Pick<
    ContextMenuParams,
    'isEditable' | 'selectionText' | 'editFlags' | 'misspelledWord' | 'dictionarySuggestions'
  >,
  labels: MenuLabels,
  actions: { replace(word: string): void; learn(word: string): void },
): Item[] {
  const { editFlags, misspelledWord } = params;
  if (!params.isEditable) {
    return params.selectionText.trim() ? [{ role: 'copy', label: labels.copy }] : [];
  }
  const spelling: Item[] = misspelledWord
    ? [
        ...params.dictionarySuggestions.map((word) => ({
          label: word,
          click: () => actions.replace(word),
        })),
        { label: labels.addToDictionary, click: () => actions.learn(misspelledWord) },
        separator,
      ]
    : [];
  return [
    ...spelling,
    { role: 'undo', label: labels.undo, enabled: editFlags.canUndo },
    { role: 'redo', label: labels.redo, enabled: editFlags.canRedo },
    separator,
    { role: 'cut', label: labels.cut, enabled: editFlags.canCut },
    { role: 'copy', label: labels.copy, enabled: editFlags.canCopy },
    { role: 'paste', label: labels.paste, enabled: editFlags.canPaste },
    separator,
    { role: 'selectAll', label: labels.selectAll, enabled: editFlags.canSelectAll },
  ];
}
