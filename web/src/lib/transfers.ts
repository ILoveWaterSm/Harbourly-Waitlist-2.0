import 'server-only';
import { db } from './db';
import { putEmail } from './outbox';
import { paymentsNamed, type Payments, type Provider } from './services/payments';

/** Tries before a person has to look: about a day for a refund. A payout may have to wait about ten days for the gamer's payment to reach our balance. */
const TRIES = { refund: 12, payout: 45 };
type Kind = keyof typeof TRIES;
type Due = {
  id: string; as: string; booking: string; payment: string; charge: string | null; provider: Payments['name']; amount: number; currency: string; ref: string | null; attempts: number;
  coach: string; account: string | null; accountAt: Provider | null; ready: boolean;
};

/**
 * Sends the refunds, or the payouts, that are waiting. Each is claimed first, by moving its next try, so two runs at once can't both send
 * it, and nothing is locked while the provider is asked.
 */
async function send(kind: Kind) {
  const sql = db();
  const due = await sql<Due[]>`
    with claimed as (
      update transfers set attempts = attempts + 1, next_try_at = now() + least(power(2, attempts + 1), 360) * interval '1 minute'
      where id in (select id from transfers where kind = ${kind} and status = 'pending' and next_try_at <= now() order by next_try_at limit 20 for update skip locked)
      returning id, coalesce(sent_as, id) as as_id, booking_id, payment_id, amount, currency, provider_ref, attempts)
    select c.id, c.as_id as "as", c.booking_id as booking, p.id as payment, p.provider_charge as charge, p.provider, c.amount, c.currency, c.provider_ref as ref, c.attempts,
           b.coach_id as coach, k.payout_account as account, k.payout_provider as "accountAt", k.payout_status = 'verified' as ready
    from claimed c join payments p on p.id = c.payment_id join bookings b on b.id = c.booking_id join coaches k on k.id = b.coach_id`;
  await Promise.all(due.map(async (t) => {
    try {
      const r = await (kind === 'refund' ? refund(t) : payOut(t));
      if (r.state === 'sent') await sql.begin(async (tx) => {
        const [sent] = await tx`update transfers set status = 'sent', provider_ref = ${r.ref}, sent_at = now(), last_error = null where id = ${t.id} and status = 'pending' returning id`;
        if (sent && kind === 'payout') await putEmail(tx, `payment_released:${t.id}`, t.coach, 'payment_released', { booking: t.booking, as: 'coach', path: `/coach/sessions/${t.booking}` });
      });
      // The provider has it. Looking again in an hour isn't a failed try.
      else if (r.state === 'waiting') await sql`update transfers set provider_ref = ${r.ref}, attempts = 0, next_try_at = now() + interval '1 hour', last_error = null where id = ${t.id} and status = 'pending'`;
      else await giveUp(t.id, kind, r.why ?? 'Refused by the provider', r.ref, true);
    } catch (e) {
      console.error(`${kind} ${t.id} not sent`, e);
      if (t.attempts >= TRIES[kind]) await giveUp(t.id, kind, String(e), t.ref);
      else await sql`update transfers set last_error = ${String(e).slice(0, 500)} where id = ${t.id}`;
    }
  }));
  return due.length;
}
function refund(t: Due) {
  if (!t.charge) throw new Error('No charge to refund');
  return paymentsNamed(t.provider).refund({ ...t, id: t.as, charge: t.charge });
}
function payOut(t: Due) {
  if (!t.charge) throw new Error('No charge to pay out from');
  if (!t.account || !t.ready) throw new Error('The coach has no verified payout account');
  // The money is with the provider that took it, so it can only go to an account there.
  if (t.provider !== 'test' && t.provider !== t.accountAt) throw new Error(`Paid through ${t.provider}, but the coach is paid by ${t.accountAt}`);
  return paymentsNamed(t.provider).payout({ ...t, id: t.as, charge: t.charge, account: t.account });
}
/** `refused`: the provider said no for good, so this one can never go out any more. Otherwise it may have, and we never heard. */
async function giveUp(id: string, kind: Kind, why: string, ref: string | null, refused = false) {
  console.error(`${kind} ${id} needs a person: ${why}`);
  await db()`update transfers set status = 'failed', refused = ${refused}, provider_ref = ${ref}, last_error = ${why.slice(0, 500)} where id = ${id} and status = 'pending'`;
}
export const sendRefunds = () => send('refund');
export const sendPayouts = () => send('payout');
