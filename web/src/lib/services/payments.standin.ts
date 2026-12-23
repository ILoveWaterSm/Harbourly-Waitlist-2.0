import { createHmac, randomBytes } from 'node:crypto';
import { db } from '../db';
import { BadMessage, type Message, type Payments, type Sent } from './payments';
import { standInsAllowed } from './standin';

const sign = (body: string) => createHmac('sha256', 'harbourly-test').update(body).digest('hex');
export type PretendPage = { ref: string; payment_id: string; amount: number; currency: string; title: string; done_url: string; stopped_url: string; status: string };

const tell = (p: PretendPage): Message => ({ id: 'evt_' + p.ref, about: 'paid', payment: p.payment_id, ref: p.ref, charge: 'ch_' + p.ref, amount: p.amount, currency: p.currency });

/** Pretends to be Stripe and Xendit: the page to pay on is /test-pay/<ref>, on this site. Never runs on the live site. */
export function standInPayments(): Payments {
  if (!standInsAllowed()) throw new Error('The payment stand-in cannot run here');
  const sql = db();
  return {
    name: 'test',
    async open({ id, amount, currency, title, doneUrl, stoppedUrl }) {
      const ref = 'test_' + randomBytes(9).toString('hex');
      await sql`insert into standin.payments values (${ref}, ${id}, ${amount}, ${currency}, ${title}, ${doneUrl}, ${stoppedUrl})`;
      return { ref, url: `/test-pay/${ref}` };
    },
    async close(ref) {
      const [row] = await sql<PretendPage[]>`update standin.payments set status = case status when 'open' then 'closed' else status end where ref = ${ref} returning *`;
      return row?.status === 'paid' ? tell(row) : row?.status === 'finishing' ? 'finishing' : 'closed';
    },
    async refund({ id, charge, amount, currency }) {
      await sql`insert into standin.refunds (id, charge, amount, currency) values (${id}, ${charge}, ${amount}, ${currency}) on conflict (id) do nothing`;
      const [r] = await sql<{ state: Sent['state'] | 'down' }[]>`select state from standin.refunds where id = ${id}`;
      if (r!.state === 'down') throw new Error('Pretend the provider is down');
      return { ref: 're_' + id, state: r!.state };
    },
    async payout({ id, account, amount, currency }) {
      await sql`insert into standin.payouts (id, account, amount, currency) values (${id}, ${account}, ${amount}, ${currency}) on conflict (id) do nothing`;
      const [p] = await sql<{ state: Sent['state'] | 'down' }[]>`select state from standin.payouts where id = ${id}`;
      if (p!.state === 'down') throw new Error('Pretend the provider is down');
      return { ref: 'tr_' + id, state: p!.state };
    },
    async read(body, headers) {
      if (headers.get('x-test-signature') !== sign(body)) throw new BadMessage('Wrong signature');
      return JSON.parse(body) as Message;
    },
  };
}

/** The pretend provider's own side: takes the money, and builds the signed message it would send. Null if the page was closed. */
export async function pretendToPay(ref: string) {
  if (!standInsAllowed()) throw new Error('The payment stand-in cannot run here');
  const [p] = await db()<PretendPage[]>`update standin.payments set status = 'paid' where ref = ${ref} and status = 'open' returning *`;
  if (!p) return null;
  const body = JSON.stringify(tell(p));
  return { doneUrl: p.done_url, body, headers: { 'x-test-signature': sign(body) } };
}
