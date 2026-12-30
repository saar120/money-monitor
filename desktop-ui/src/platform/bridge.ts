import type { DesktopBridge } from '@shared/desktop-bridge';

declare global {
  interface Window {
    electronAPI?: DesktopBridge;
  }
}

/** The desktop shell, or `null` when the app runs in a browser. */
export const bridge: DesktopBridge | null = window.electronAPI ?? null;
