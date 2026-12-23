import Stripe from 'stripe';
import { MINUTE } from '../time';
import { BadMessage, type Message, type Payments } from './payments';

/** Stripe's shortest life for a payment page is 30 minutes from when it opens, so it can outlast the hold. Letting go of the hold closes it. */
const SHORTEST = 31 * MINUTE;

const tell = (id: string, about: Message['about'], s: Stripe.Checkout.Session): Message => ({
  id, about, payment: s.client_reference_id ?? '', ref: s.id, charge: typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null,
  amount: s.amount_total ?? 0, currency: (s.currency ?? '').toUpperCase(),
});

/** Stripe Checkout, hosted page. Money lands with Harbourly; the coach is paid by a later transfer (Stage 7). `options` is for tests. */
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
    async read(body, headers) {
      let event: Stripe.Event;
      try { event = stripe.webhooks.constructEvent(body, headers.get('stripe-signature') ?? '', webhookSecret); } catch (e) { throw new BadMessage(String(e)); }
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
