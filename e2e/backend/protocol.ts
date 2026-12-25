import type { World } from './world.ts';

/** Passed from the test process to serve.ts in `E2E_OPTIONS`. */
export interface BackendOptions {
  world: World;
  uiDir: string;
  clockOffsetMs: number;
}

export type BackendMessage = { type: 'ready'; port: number } | { type: 'done' };
