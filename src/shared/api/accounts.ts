import type { Account as AccountRow } from '../types.js';

/** Without the reference to its stored credentials, which never leaves the server. */
export type Account = Omit<AccountRow, 'credentialsRef'>;

export interface AccountsResponse {
  accounts: Account[];
}
