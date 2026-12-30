import type { SuccessResponse } from './common.js';

export interface DemoToggleInput {
  enabled?: boolean;
}

export interface DemoStatusResponse {
  demoMode: boolean;
}

export interface DemoToggleResponse extends SuccessResponse {
  demoMode: boolean;
}
