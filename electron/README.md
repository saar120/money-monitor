# Desktop shell

Electron starts the backend inside its main process and opens the web UI from `http://localhost`. The UI talks to the shell only through `window.electronAPI`, whose contract is [desktop-bridge.ts](../src/shared/desktop-bridge.ts).

## Run it without touching real data

A plain `npm run electron:dev` or `electron .` opens the data directory of the installed app. Both switches below are needed for isolation; the second one keeps macOS from using the real Keychain entry.

```bash
npm run electron:prebuild
npx electron . --user-data-dir="$(mktemp -d)" --use-mock-keychain
```

The data directory also scopes the single instance lock, so an isolated run works beside the installed app.

```bash
npm run test:shell       # the real shell, each test on its own data directory
npm run test:electron    # unit tests
```

| Variable              | Effect                                                                      |
| --------------------- | --------------------------------------------------------------------------- |
| `MM_DESKTOP_UI`       | `vue` or `react`. Unpackaged runs only.                                     |
| `MM_SHELL_HIDDEN=1`   | No window and no Dock icon. `test:shell` sets it outside CI.                |
| `MM_SHELL_EXECUTABLE` | Runs `test:shell` against a packaged app, given the path of its executable. |

## Where things are

| File                                  | Owns                                                                        |
| ------------------------------------- | --------------------------------------------------------------------------- |
| `main.ts`                             | Startup, windows, tray, updates, shutdown                                   |
| `preload.cts`                         | The bridge, and the classes and accent colour on `<html>` before any script |
| `native-shell.ts`, `shell-input.ts`   | Calls from the page and the validation of their input                       |
| `menu-template.ts`, `menu-labels.ts`  | Application and text menus in English and Hebrew                            |
| `appearance.ts`                       | Theme, accent colour and language as the page sees them                     |
| `window-chrome.ts`, `window-state.ts` | Title bar per platform; size and position between launches                  |
| `mobile-access/`                      | Tailscale Serve and iPhone pairing                                          |

Every call from the page checks that the sender is the app's own page and validates its input.

## State

- Theme and language are `APP_THEME` and `APP_LANGUAGE` in `config.json`. The page gets them synchronously from `getAppearance()`. It cannot use `localStorage`: the port, and so the origin, changes at every launch.
- Window size and position are in `window-state.json`.

## Menu commands

The menu sends an `AppCommand` to the page; the page decides what it does. Go to a page with Ctrl/Cmd+1 to 9, back and forward with Cmd+[ and Cmd+] on macOS or Alt+arrows elsewhere, find with Ctrl/Cmd+F, settings with Ctrl/Cmd+comma. Sync has no shortcut on purpose, because it signs in to banks.

## File dialogs

`<input type="file">` and blob downloads open the native dialogs. The request and navigation rules in `main.ts` let both through, and `test:shell` covers it, so the bridge has no file calls.

## Switching to the React UI

1. Set `DEFAULT_DESKTOP_UI` in `desktop-ui.ts` to `react`. This also turns on the custom title bar on Windows and Linux, the theme owned by the shell, and the app command menu items.
2. In `package.json`, replace `dashboard/dist` with `desktop-ui/dist` in `build.files`, and build it in `build`.
3. Delete `update-state.ts` together with `dashboard/`.
