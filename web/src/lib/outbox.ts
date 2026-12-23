import { after } from 'next/server';
import type { Tx } from './db';

/** Does something once the response has gone out. If it can't, or fails, the timed job does it within a minute. */
export function soon(work: () => Promise<unknown>) {
  try { after(() => work().catch((e: unknown) => console.error('Left for the timed job', e))); } catch { /* not answering a request: the timed job itself, or a test */ }
}
export const mailSoon = () => soon(async () => (await import('./mailer')).sendEmails());

/** Writes an email in the same transaction as the change that causes it. The key makes sure it goes out once. `data.path` is a page on this site. */
export const putEmail = async (tx: Tx, key: string, to: string, kind: string, data: Record<string, string>) => {
  await tx`insert into emails (dedupe_key, account_id, kind, data) values (${key}, ${to}, ${kind}, ${tx.json(data)}) on conflict (dedupe_key) do nothing`;
  mailSoon();
};
