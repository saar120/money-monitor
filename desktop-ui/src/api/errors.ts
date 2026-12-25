import type { ErrorBody } from '@shared/api/common';

/** The server answered, and the answer was no. No answer at all is a plain `TypeError`. */
export class ApiError extends Error {
  readonly status: number;
  /** Stable name of the problem, for example `mutation_conflict`. Never shown to people. */
  readonly code: string;
  /** After a conflict: the record as it is saved now. */
  readonly current: unknown;

  constructor(status: number, body: ErrorBody) {
    super(body.error);
    this.name = 'ApiError';
    this.status = status;
    this.code = body.code ?? body.error;
    this.current = body.current;
  }
}

/** True when a write may or may not have been saved, so only the same command may be sent again. */
export function outcomeUnknown(error: unknown): boolean {
  return !(error instanceof ApiError) || error.status >= 500;
}
