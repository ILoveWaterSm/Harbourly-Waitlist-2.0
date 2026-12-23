import 'server-only';
import { db } from './db';
import { paymentsNamed, type Payments } from './services/payments';

/** Tries before a person has to look: about a day. */
const TRIES = 12;

/**
 * Sends the refunds that are waiting. Each is claimed first, by moving its next try, so two runs at once can't both send it, and nothing
 * is locked while the provider is asked. Payouts wait in the same table for Stage 7.
 */
export async function sendRefunds() {
  const sql = db();
  const due = await sql<{ id: string; payment: string; charge: string | null; provider: Payments['name']; amount: number; currency: string; ref: string | null; attempts: number }[]>`
    with claimed as (
      update transfers set attempts = attempts + 1, next_try_at = now() + least(power(2, attempts + 1), 360) * interval '1 minute'
      where id in (select id from transfers where kind = 'refund' and status = 'pending' and next_try_at <= now() order by next_try_at limit 20 for update skip locked)
      returning id, payment_id, amount, currency, provider_ref, attempts)
    select c.id, p.id as payment, p.provider_charge as charge, p.provider, c.amount, c.currency, c.provider_ref as ref, c.attempts from claimed c join payments p on p.id = c.payment_id`;
  await Promise.all(due.map(async (t) => {
    try {
      if (!t.charge) throw new Error('No charge to refund');
      const r = await paymentsNamed(t.provider).refund({ ...t, charge: t.charge });
      if (r.state === 'sent') await sql`update transfers set status = 'sent', provider_ref = ${r.ref}, sent_at = now(), last_error = null where id = ${t.id}`;
      // The provider has it. Looking again in an hour isn't a failed try.
      else if (r.state === 'waiting') await sql`update transfers set provider_ref = ${r.ref}, attempts = 0, next_try_at = now() + interval '1 hour', last_error = null where id = ${t.id}`;
      else await giveUp(t.id, r.why ?? 'Refused by the provider', r.ref);
    } catch (e) {
      console.error(`Refund ${t.id} not sent`, e);
      if (t.attempts >= TRIES) await giveUp(t.id, String(e), t.ref);
      else await sql`update transfers set last_error = ${String(e).slice(0, 500)} where id = ${t.id}`;
    }
  }));
  return due.length;
}
async function giveUp(id: string, why: string, ref: string | null) {
  console.error(`Refund ${id} needs a person: ${why}`);
  await db()`update transfers set status = 'failed', provider_ref = ${ref}, last_error = ${why.slice(0, 500)} where id = ${id}`;
}
