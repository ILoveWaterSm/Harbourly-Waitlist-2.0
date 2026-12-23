import Stripe from 'stripe';
import { MINUTE } from '../time';
import { BadMessage, type Message, type Payments, type Sent } from './payments';

/** Stripe's shortest life for a payment page is 30 minutes from when it opens, so it can outlast the hold. Letting go of the hold closes it. */
const SHORTEST = 31 * MINUTE;

const tell = (id: string, about: Message['about'], s: Stripe.Checkout.Session): Message => ({
  id, about, payment: s.client_reference_id ?? '', ref: s.id, charge: typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null,
  amount: s.amount_total ?? 0, currency: (s.currency ?? '').toUpperCase(),
});

const refundState = (r: Stripe.Refund): Sent => ({
  ref: r.id, state: r.status === 'succeeded' ? 'sent' : r.status === 'failed' || r.status === 'canceled' ? 'failed' : 'waiting', why: r.failure_reason ?? undefined,
});

/** Stripe Checkout, hosted page. Money lands with Harbourly; the coach is paid by a later transfer. `options` is for tests. */
export function stripePayments(key: string, webhookSecret: string, options: Stripe.StripeConfig = {}): Payments {
  const stripe = new Stripe(key, { timeout: 10_000, maxNetworkRetries: 1, ...options });
  return {
    name: 'stripe',
    async open({ id, amount, currency, title, email, until, doneUrl, stoppedUrl }) {
      const session = await stripe.checkout.sessions.create({
        mode: 'payment', client_reference_id: id, customer_email: email,
        line_items: [{ quantity: 1, price_data: { currency: currency.toLowerCase(), unit_amount: amount, product_data: { name: title } } }],
        // Charged in the coach's currency; the gamer's bank converts (DECISIONS.md, "Currency display").
        adaptive_pricing: { enabled: false },
        payment_intent_data: { transfer_group: id, metadata: { payment: id } },
        expires_at: Math.ceil(Math.max(until.getTime(), Date.now() + SHORTEST) / 1000),
        success_url: doneUrl, cancel_url: stoppedUrl,
      });
      if (!session.url) throw new Error('Stripe gave no payment page');
      return { ref: session.id, url: session.url };
    },
    async close(ref) {
      try { await stripe.checkout.sessions.expire(ref); return 'closed'; } catch (e) {
        // Refused unless the page is still open, so find out which way it ended.
        if (!(e instanceof Stripe.errors.StripeInvalidRequestError)) throw e;
        const s = await stripe.checkout.sessions.retrieve(ref, { expand: ['payment_intent'] });
        if (s.status === 'expired') return 'closed';
        if (s.status !== 'complete') throw e;
        if (s.payment_status === 'paid') return tell(`looked:${ref}`, 'paid', s);
        // A slower method: still going through, unless it has already failed.
        const how = typeof s.payment_intent === 'object' ? s.payment_intent?.status : undefined;
        return how === 'requires_payment_method' || how === 'canceled' ? 'closed' : 'finishing';
      }
    },
    async refund({ id, payment, charge, amount, ref }) {
      if (ref) return refundState(await stripe.refunds.retrieve(ref));
      // Stripe forgets idempotency keys after a while, so look for one we made earlier before making another.
      const made = (await stripe.refunds.list({ payment_intent: charge, limit: 100 })).data.find((r) => r.metadata?.transfer === id);
      return refundState(made ?? await stripe.refunds.create({ payment_intent: charge, amount, metadata: { transfer: id, payment } }, { idempotencyKey: `refund-${id}` }));
    },
    async payout({ id, payment, charge, account, amount, currency }) {
      const made = (await stripe.transfers.list({ transfer_group: payment, limit: 100 })).data.find((t) => t.metadata?.transfer === id);
      if (made) return { ref: made.id, state: made.reversed ? 'failed' : 'sent', why: made.reversed ? 'Taken back at Stripe' : undefined };
      // Tied to the gamer's own charge, so it goes through before that money has reached our balance.
      const { latest_charge: from } = await stripe.paymentIntents.retrieve(charge);
      if (!from) throw new Error('Stripe has no charge for this payment');
      const t = await stripe.transfers.create({
        amount, currency: currency.toLowerCase(), destination: account, source_transaction: typeof from === 'string' ? from : from.id, transfer_group: payment, metadata: { transfer: id, payment },
      }, { idempotencyKey: `payout-${id}` });
      return { ref: t.id, state: 'sent' };
    },
    async read(body, headers) {
      let event: Stripe.Event;
      try { event = stripe.webhooks.constructEvent(body, headers.get('stripe-signature') ?? '', webhookSecret); } catch (e) { throw new BadMessage(String(e)); }
      if (event.type === 'refund.failed') {
        const r = event.data.object as Stripe.Refund;
        return r.metadata?.payment ? { id: event.id, about: 'refund_failed', payment: r.metadata.payment, ref: r.id, charge: null, amount: r.amount, currency: r.currency.toUpperCase() } : null;
      }
      const about = event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded' ? 'paid'
        : event.type === 'checkout.session.async_payment_failed' ? 'failed' : event.type === 'checkout.session.expired' ? 'expired' : null;
      if (!about) return null;
      const s = event.data.object as Stripe.Checkout.Session;
      if (!s.client_reference_id) return null;                               // not one of ours
      if (about === 'paid' && s.payment_status !== 'paid') return null;     // a slower method: another message says how it went
      return tell(event.id, about, s);
    },
  };
}
