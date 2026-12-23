import Stripe from 'stripe';
import { BadMessage, type Provider } from './payments';
import { standInPayoutAccounts } from './payout-accounts.standin';
import { pick } from './standin';

/** Where a coach's own account stands. 'unfinished': the provider still needs something from them. 'checking': it's the provider's turn. */
export type Standing = 'unfinished' | 'checking' | 'verified' | 'failed';
/** Coaches' own accounts with Stripe or Xendit, where they prove who they are and are paid. */
export type PayoutAccounts = {
  name: Provider | 'test';
  /** The provider emails the coach its link, so there is no page for us to send them to. */
  emailsLink: boolean;
  /** Asking twice for the same coach still makes one account. If not, a lost answer needs a person. */
  canAskTwice: boolean;
  /** Makes an account and gives back its id. Throws `Refused` if the provider said no, so there surely is none. */
  create(c: { coach: string; email: string; country: string; name: string }): Promise<string>;
  /** A page on the provider's site to carry on at. Null if the provider emails the coach a link itself. */
  link(account: string, backUrl: string): Promise<string | null>;
  look(account: string): Promise<Standing>;
  /** A page where the coach sees their money. */
  dashboard(account: string): Promise<string>;
  /** Reads a message sent to /api/payouts/<name>. Gives back the account it's about, which is then looked up. Null if it isn't about anything we act on. */
  read(body: string, headers: Headers): Promise<string | null>;
};

export class Refused extends Error {}

export function payoutAccountsFor(provider: Provider): PayoutAccounts {
  const { STRIPE_SECRET_KEY: key, STRIPE_CONNECT_WEBHOOK_SECRET: secret, XENDIT_SECRET_KEY: xKey } = process.env;
  return provider === 'stripe'
    ? pick('Stripe payouts', { STRIPE_SECRET_KEY: key, STRIPE_CONNECT_WEBHOOK_SECRET: secret }, () => stripePayoutAccounts(key!, secret!), () => standInPayoutAccounts())
    : pick('Xendit payouts', { XENDIT_SECRET_KEY: xKey }, () => xenditPayoutAccounts(xKey!), () => standInPayoutAccounts('xendit'));
}

/** Stripe Connect, Express accounts: Stripe's own pages check the ID and the bank account. `options` is for tests. */
export function stripePayoutAccounts(key: string, webhookSecret: string, options: Stripe.StripeConfig = {}): PayoutAccounts {
  const stripe = new Stripe(key, { timeout: 15_000, maxNetworkRetries: 1, ...options });
  return {
    name: 'stripe', emailsLink: false, canAskTwice: true,
    async create({ coach, email, country }) {
      const a = await stripe.accounts.create({
        type: 'express', country, email, business_type: 'individual', capabilities: { transfers: { requested: true } },
        business_profile: { product_description: 'One-to-one video game coaching through Harbourly' }, metadata: { coach },
      }, { idempotencyKey: `payout-account-${coach}` });
      return a.id;
    },
    link: async (account, backUrl) => (await stripe.accountLinks.create({ account, type: 'account_onboarding', return_url: backUrl, refresh_url: backUrl })).url,
    async look(account) {
      const a = await stripe.accounts.retrieve(account), r = a.requirements;
      if (r?.disabled_reason?.startsWith('rejected')) return 'failed';
      if (a.payouts_enabled && a.capabilities?.transfers === 'active') return 'verified';      // even if something is asked for again, they can be paid
      if (r?.errors?.length) return 'failed';
      return !a.details_submitted || r?.currently_due?.length || r?.past_due?.length ? 'unfinished' : 'checking';
    },
    dashboard: async (account) => (await stripe.accounts.createLoginLink(account)).url,
    async read(body, headers) {
      try {
        const event = stripe.webhooks.constructEvent(body, headers.get('stripe-signature') ?? '', webhookSecret);
        return event.type === 'account.updated' || event.type === 'capability.updated' ? event.account ?? null : null;
      } catch (e) { throw new BadMessage(String(e)); }
    },
  };
}

const STANDS: Record<string, Standing> = { INVITED: 'unfinished', REGISTERED: 'unfinished', AWAITING_DOCS: 'unfinished', PENDING_VERIFICATION: 'checking', LIVE: 'verified', SUSPENDED: 'failed' };
/** Xendit xenPlatform, managed accounts: Xendit emails the coach an invitation and checks them on its own site. It sends no message we can rely on, so the timed job looks. */
export function xenditPayoutAccounts(key: string, base = 'https://api.xendit.co'): PayoutAccounts {
  async function call(path: string, body?: object) {
    const res = await fetch(base + path, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(15_000), body: body && JSON.stringify(body), headers: { Authorization: 'Basic ' + Buffer.from(key + ':').toString('base64'), ...(body && { 'Content-Type': 'application/json' }) } });
    const a = await res.json().catch(() => ({})) as { id?: string; status?: string; error_code?: string };
    const said = `Xendit answered ${res.status} ${a.error_code ?? ''}`;
    if (res.status >= 400 && res.status < 500 && res.status !== 408) throw new Refused(said);
    if (!res.ok || !a.id) throw new Error(said);
    return { id: a.id, status: a.status ?? '' };
  }
  return {
    name: 'xendit', emailsLink: true, canAskTwice: false,
    create: async ({ email, name }) => (await call('/v2/accounts', { email, type: 'MANAGED', public_profile: { business_name: name } })).id,
    link: async () => null,
    async look(account) {
      const { status } = await call(`/v2/accounts/${encodeURIComponent(account)}`), stands = STANDS[status];
      if (!stands) throw new Error(`Xendit account is ${status}, which we don't know`);
      return stands;
    },
    dashboard: async () => 'https://dashboard.xendit.co',
    async read() { throw new BadMessage('Xendit sends nothing here'); },
  };
}
