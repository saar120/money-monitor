import type { Member } from '../types.js';

export type { Member };

/** Includes people who were removed, because their past purchases still name them. */
export interface MembersResponse {
  members: Member[];
}
