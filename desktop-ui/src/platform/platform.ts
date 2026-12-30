import { bridge } from './bridge';

export type Platform = 'mac' | 'windows' | 'linux' | 'browser';

const shells: Partial<Record<string, Platform>> = {
  darwin: 'mac',
  win32: 'windows',
  linux: 'linux',
};

/** Where the app runs. CSS reads the same value from `<html data-platform>`. */
export const platform: Platform = (bridge && shells[bridge.platform]) ?? 'browser';

/** True on a Mac, also in a browser: Command replaces Control and shortcuts are written as symbols. */
export const usesCommandKey = platform === 'browser' ? isMacBrowser() : platform === 'mac';

function isMacBrowser() {
  return navigator.userAgent.includes('Macintosh');
}
