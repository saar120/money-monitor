import { z } from 'zod';
import type { SuccessResponse } from './common.js';

export const demoToggleSchema = z.object({
  enabled: z.boolean().optional(),
});
export type DemoToggleInput = z.input<typeof demoToggleSchema>;

export interface DemoStatusResponse {
  demoMode: boolean;
}

export interface DemoToggleResponse extends SuccessResponse {
  demoMode: boolean;
}
