import { createHmac } from 'node:crypto';
import { db } from '../db';
import { BadMessage, type Provider } from './payments';
import type { PayoutAccounts, Standing } from './payout-accounts';
import { standInsAllowed } from './standin';

const sign = (body: string) => createHmac('sha256', 'harbourly-test').update(body).digest('hex');
export type PretendAccount = { id: string; email: string; country: string; state: Standing | 'down'; done_url: string | null };

/** Pretends to be where coaches prove who they are: the page is /test-payout/<account>, on this site. Never runs on the live site. */
export function standInPayoutAccounts(like: Provider = 'stripe'): PayoutAccounts {
  if (!standInsAllowed()) throw new Error('The payout stand-in cannot run here');
  const sql = db();
  return {
    name: 'test', emailsLink: like === 'xendit', canAskTwice: like !== 'xendit',
    async create({ coach, email, country }) {
      const [a] = await sql`insert into standin.payout_accounts (id, coach, email, country) values (${'test_acct_' + coach}, ${coach}, ${email}, ${country}) on conflict (coach) do update set email = excluded.email returning id`;
      return a!.id as string;
    },
    async link(account, backUrl) { await sql`update standin.payout_accounts set done_url = ${backUrl} where id = ${account}`; return like === 'xendit' ? null : `/test-payout/${account}`; },
    async look(account) {
      const [a] = await sql<PretendAccount[]>`select state from standin.payout_accounts where id = ${account}`;
      if (!a || a.state === 'down') throw new Error('Pretend the provider is down');
      return a.state;
    },
    dashboard: async (account) => `/test-payout/${account}?money=1`,
    async read(body, headers) {
      if (headers.get('x-test-signature') !== sign(body)) throw new BadMessage('Wrong signature');
      return (JSON.parse(body) as { account: string }).account;
    },
  };
}
/** The pretend provider makes up its mind, and builds the signed message it would send. */
export async function pretendToCheck(account: string, state: Standing) {
  if (!standInsAllowed()) throw new Error('The payout stand-in cannot run here');
  const [a] = await db()<PretendAccount[]>`update standin.payout_accounts set state = ${state} where id = ${account} returning *`;
  if (!a) return null;
  const body = JSON.stringify({ account });
  return { doneUrl: a.done_url ?? '/coach/payout', body, headers: { 'x-test-signature': sign(body) } };
}
