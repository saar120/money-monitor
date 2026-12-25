import { join } from 'node:path';

type DesktopUi = 'vue' | 'react';

/**
 * The UI that ships. Switching to `react` also turns on what only the React UI supports: the
 * custom title bar on Windows and Linux, the shell-owned theme and the app command menu items.
 */
const DEFAULT_DESKTOP_UI: DesktopUi = 'vue';

const BUILD_DIR: Record<DesktopUi, string[]> = {
  vue: ['dashboard', 'dist'],
  react: ['desktop-ui', 'dist'],
};

/** `MM_DESKTOP_UI` picks the UI of unpackaged runs only. */
export function resolveDesktopUi(options: {
  appRoot: string;
  isPackaged: boolean;
  override: string | undefined;
}): { isReact: boolean; dir: string } {
  const { appRoot, isPackaged, override } = options;
  const ui =
    !isPackaged && (override === 'vue' || override === 'react') ? override : DEFAULT_DESKTOP_UI;
  return { isReact: ui === 'react', dir: join(appRoot, ...BUILD_DIR[ui]) };
}
