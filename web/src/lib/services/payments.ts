import { standInPayments } from './payments.standin';
import { pick } from './standin';
import { stripePayments } from './stripe';
import { xenditPayments } from './xendit';

/** A page on the provider's site where a booking is paid for, and the provider's messages about it. Amounts are in minor units. */
export type Payments = {
  name: 'stripe' | 'xendit' | 'test';
  /** Opens a page to pay on. `id` is our payment's id, which comes back in every message about it. `until` is when the hold runs out. */
  open(p: { id: string; amount: number; currency: string; title: string; email: string; until: Date; doneUrl: string; stoppedUrl: string }): Promise<{ ref: string; url: string }>;
  /** Shuts the page so it can't be paid any more. Too late if it's being paid ('finishing') or has been: then it gives the same message the provider sends about it. */
  close(ref: string): Promise<'closed' | 'finishing' | Message>;
  /**
   * Gives money back. `id` is our transfer's id: asking again with it never refunds twice. `ref` is the provider's id for the refund, once
   * there is one. 'waiting' means the provider has it but isn't done, so ask again later. Throws if it should simply be tried again.
   */
  refund(r: { id: string; payment: string; charge: string; amount: number; currency: string; ref: string | null }): Promise<Sent>;
  /** Pays a coach out of a payment we hold. `account` is the coach's account with this provider. Like `refund`: asking again with the same id never pays twice. */
  payout(p: { id: string; payment: string; charge: string; account: string; amount: number; currency: string }): Promise<Sent>;
  /** Reads a message sent to /api/payments/<name>. Throws BadMessage if the provider didn't send it; null if it isn't about anything we act on. */
  read(body: string, headers: Headers): Promise<Message | null>;
};
/** How a refund or payout stands. */
export type Sent = { ref: string; state: 'sent' | 'waiting' | 'failed'; why?: string };
/** 'refund_failed': a refund that had gone through came back. `ref` is then the refund's id. */
export type Message = { id: string; about: 'paid' | 'failed' | 'expired' | 'refund_failed'; payment: string; ref: string; charge: string | null; amount: number; currency: string };
export class BadMessage extends Error {}

export type Provider = 'stripe' | 'xendit';
export const PROVIDER_NAMES: Record<Provider, string> = { stripe: 'Stripe', xendit: 'Xendit' };

/** The provider for a coach's country. */
export function paymentsFor(provider: Provider): Payments {
  const { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: secret, XENDIT_SECRET_KEY: xKey, XENDIT_WEBHOOK_TOKEN: xToken, XENDIT_ACCOUNT_ID: xAccount } = process.env;
  return provider === 'stripe'
    ? pick('Stripe', { STRIPE_SECRET_KEY: key, STRIPE_WEBHOOK_SECRET: secret }, () => stripePayments(key!, secret!), standInPayments)
    : pick('Xendit', { XENDIT_SECRET_KEY: xKey, XENDIT_WEBHOOK_TOKEN: xToken, XENDIT_ACCOUNT_ID: xAccount }, () => xenditPayments(xKey!, xToken!, xAccount!), standInPayments);
}
/** The one a payment was made with, which may not be the one a new payment would use. */
export const paymentsNamed = (name: Payments['name']) => (name === 'test' ? standInPayments() : paymentsFor(name));
