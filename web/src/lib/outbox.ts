import type { Tx } from './db';

/** Writes an email in the same transaction as the change that causes it. The key makes sure it goes out once. `data.path` is a page on this site. */
export const putEmail = (tx: Tx, key: string, to: string, kind: string, data: Record<string, string>) =>
  tx`insert into emails (dedupe_key, account_id, kind, data) values (${key}, ${to}, ${kind}, ${tx.json(data)}) on conflict (dedupe_key) do nothing`;
