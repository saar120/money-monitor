const dbContextTokens = new WeakMap<object, string>();
let nextDbContextToken = 0;

/**
 * Return a stable opaque token identifying a specific active database instance
 * (changes whenever Demo Mode swaps `db` to a different SQLite connection).
 */
export function getDbContextToken(database: object): string {
  let token = dbContextTokens.get(database);
  if (!token) {
    token = `db-${++nextDbContextToken}`;
    dbContextTokens.set(database, token);
  }
  return token;
}
