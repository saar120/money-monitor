import type { World } from './world.ts';

/** Passed from the test process to serve.ts in `E2E_OPTIONS`. */
export interface BackendOptions {
  world: World;
  uiDir: string;
  clockOffsetMs: number;
  /** Rebind to the same port on restart. */
  port?: number;
  /** Skip seeding when restarting on an existing data directory. */
  skipSeed?: boolean;
}

export type BackendCommand =
  | 'hold-ai'
  | 'hold-ai-after-tool'
  | 'release-ai'
  | 'release-ai-after-tool'
  | 'fail-categorization'
  | 'stop';

export type BackendMessage = { type: 'ready'; port: number } | { type: 'done' };
