import postgres from 'postgres';

/** One pool per server process, kept across hot reloads in development. */
const store = globalThis as unknown as { harbourlyDb?: postgres.Sql };

export function db() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  // prepare: false lets this run through Supabase's transaction pooler
  return (store.harbourlyDb ??= postgres(url, { prepare: false, max: 5, idle_timeout: 20 }));
}

export type Tx = postgres.TransactionSql;

/**
 * Reads as a person (or as a visitor, with null). Row-level security applies, so a page can only
 * show what that person is allowed to see. Use this for every read a page makes.
 */
export function readAs<T>(accountId: string | null, fn: (tx: Tx) => Promise<T>) {
  return db().begin('read only', async (tx) => {
    const claims = accountId ? JSON.stringify({ sub: accountId, role: 'authenticated' }) : '';
    await tx`select set_config('request.jwt.claims', ${claims}, true)`;
    await tx.unsafe(accountId ? 'set local role authenticated' : 'set local role anon');
    return fn(tx);
  }) as Promise<T>;
}
