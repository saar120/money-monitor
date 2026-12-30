import { z } from 'zod';
import type { Member } from '../types.js';

export type { Member };

export const createMemberSchema = z.object({
  name: z.string().min(1).max(100),
});
export type CreateMemberInput = z.input<typeof createMemberSchema>;

export const updateMemberSchema = z.object({
  name: z.string().min(1).max(100).optional(),
  isActive: z.boolean().optional(),
});
export type UpdateMemberInput = z.input<typeof updateMemberSchema>;

/** Includes people who were removed, because their past purchases still name them. */
export interface MembersResponse {
  members: Member[];
}

export interface MemberResponse {
  member: Member;
}
