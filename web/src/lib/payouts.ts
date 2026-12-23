import 'server-only';
import type { CoachStatus } from './apply';
import { db, readAs } from './db';
import { mailSoon } from './outbox';
import { payoutAccountsFor, Refused, type PayoutAccounts, type Standing } from './services/payout-accounts';
import { standInPayoutAccounts } from './services/payout-accounts.standin';
import type { Provider } from './services/payments';
import { siteUrl } from './services/standin';
import { DAY, HOUR, LIMITS, MINUTE } from './time';

export type PayoutStatus = 'not_started' | 'in_progress' | 'verified' | 'failed';
export type Payout = { coach: CoachStatus; country: string; provider: Provider; status: PayoutStatus; submitted: boolean; account: string | null; email: string };

export async function getPayout(who: string): Promise<Payout | null> {
  const [p] = await readAs(who, (tx) => tx<Omit<Payout, 'email'>[]>`
    select c.status as coach, n.name as country, coalesce(c.payout_provider, n.payout_provider) as provider, c.payout_status as status, c.payout_submitted as submitted, c.payout_account as account
    from coaches c join accounts a on a.id = c.id join countries n on n.code = a.country where c.id = ${who}`);
  return p ? { ...p, email: (await db()<{ email: string }[]>`select email from auth.users where id = ${who}`)[0]!.email } : null;
}
/** Once they're in. A coach who is suspended keeps the account they have. */
export const canSetUpPayouts = (p: Payout) => p.coach === 'approved' || p.coach === 'live';

/** Goes live if everything is done. Safe to try after any step. */
export async function goLive(who: string) {
  const [r] = await db()<{ live: boolean }[]>`select go_live(${who}) as live`;
  if (r!.live) mailSoon();
  return r!.live;
}

/** How long making an account may take before another try is let in. */
const MAKING = 2 * MINUTE;
/** The page to set up payouts at, made on the first go. `emailed`: the provider has sent the link itself. `lost`: we never heard whether there is an account, so a person has to look. Null if it's being made this moment, or can't be. */
export async function openPayout(who: string): Promise<{ url: string } | { emailed: true } | { lost: true } | null> {
  const p = await getPayout(who), sql = db();
  if (!p?.provider || !canSetUpPayouts(p)) return null;
  const service = payoutAccountsFor(p.provider);
  let account = p.account;
  if (!account) {
    // Claimed first and let go of before the provider is asked, so two clicks make one account and nothing is locked meanwhile.
    const [mine] = await sql<{ country: string; name: string }[]>`
      update coaches c set payout_started_at = now() from accounts a where c.id = ${who} and a.id = c.id and c.payout_account is null and c.status in ('approved', 'live')
        and (c.payout_started_at is null or ${service.canAskTwice} and c.payout_started_at < now() - ${MAKING} * interval '1 millisecond') returning a.country, a.first_name || ' ' || a.last_name as name`;
    if (!mine) { account = (await getPayout(who))?.account ?? null; if (!account) return await lost(who, service) ? { lost: true } : null; } else {
      try { account = await service.create({ coach: who, email: p.email, ...mine }); } catch (e) {
        console.error('Payout account not made', e);
        if (!service.canAskTwice && !(e instanceof Refused)) return { lost: true };
        await sql`update coaches set payout_started_at = null where id = ${who} and payout_account is null`; throw e;
      }
      await sql`update coaches set payout_account = ${account}, payout_provider = ${p.provider}, payout_status = 'in_progress' where id = ${who} and payout_account is null`;
    }
  }
  const url = await service.link(account, `${siteUrl()}/coach/payout`);
  return url ? { url } : { emailed: true };
}
/** Whether making their account was begun a while ago and never heard of again. */
async function lost(who: string, service: PayoutAccounts) {
  return !service.canAskTwice && (await db()`select from coaches where id = ${who} and payout_account is null and payout_started_at < now() - ${MAKING} * interval '1 millisecond'`).length > 0;
}
export const emailsLink = (p: Payout) => payoutAccountsFor(p.provider).emailsLink;
export async function openPayoutDashboard(who: string) {
  const p = await getPayout(who);
  return p?.account && p.status === 'verified' ? payoutAccountsFor(p.provider).dashboard(p.account) : null;
}

const STATUS: Record<Standing, PayoutStatus> = { unfinished: 'in_progress', checking: 'in_progress', verified: 'verified', failed: 'failed' };
/** Asks the provider how an account stands and keeps the answer. `asked` keeps an older answer from undoing a newer one. */
async function look(who: string, account: string, service: PayoutAccounts) {
  const [{ asked }] = await db()<[{ asked: string }]>`select clock_timestamp()::text as asked`, stands = await service.look(account);
  await db()`update coaches set payout_status = ${STATUS[stands]}, payout_submitted = ${stands === 'checking' || stands === 'verified'}, payout_checked_at = ${asked} where id = ${who} and payout_account = ${account} and (payout_checked_at is null or payout_checked_at <= ${asked}::timestamptz)`;
  if (stands === 'verified') await goLive(who);
}
/** When they come back from the provider, whose message may not have arrived yet. */
export async function lookAtPayout(who: string) {
  const p = await getPayout(who);
  if (p?.account && p.status !== 'verified') await look(who, p.account, payoutAccountsFor(p.provider));
}
/** The provider says something changed. What it says isn't taken as is: the account is looked up. */
export async function payoutChanged(service: PayoutAccounts, account: string) {
  const [c] = await db()<{ id: string }[]>`select id from coaches where payout_account = ${account} and ${service.name === 'test' ? db()`true` : db()`payout_provider = ${service.name}`}`;
  if (!c) throw new Error('A payout account we don’t know, or don’t know yet');
  await look(c.id, account, service);
}
/** The service behind a message's address, never the stand-in at a real provider's. */
export const payoutAccountsNamed = (name: PayoutAccounts['name']) => (name === 'test' ? standInPayoutAccounts() : payoutAccountsFor(name));

/** For the timed job: asks again about accounts that aren't through yet, in case a message was missed. Every hour, and once a day after two months. */
export async function lookAgain() {
  const due = await db()<{ id: string; account: string; provider: Provider }[]>`
    update coaches set payout_checked_at = now() where id in (select id from coaches where payout_status in ('in_progress', 'failed') and coalesce(payout_checked_at, payout_started_at, now() - interval '2 days') < now() - case when payout_started_at > now() - interval '60 days' then ${HOUR}::float8 else ${DAY}::float8 end * interval '1 millisecond' order by payout_checked_at nulls first limit 20 for update skip locked) returning id, payout_account as account, payout_provider as provider`;
  const failed = (await Promise.allSettled(due.map((c) => look(c.id, c.account, payoutAccountsFor(c.provider))))).filter((r) => r.status === 'rejected');
  if (failed.length) throw new Error(`${failed.length} payout accounts not looked at: ${String(failed[0]!.reason)}`);
}
/** For the timed job: anyone whose last step was done but who isn't live, say because the server stopped in between. */
export async function goLiveAll() {
  for (const { id } of await db()<{ id: string }[]>`select c.id from coaches c join accounts a on a.id = c.id where c.status = 'approved' and c.payout_status = 'verified' and c.profile_done_at is not null and a.phone_verified_at is not null`) await goLive(id);
}
/** For the timed job: one reminder to those who were approved a few days ago and still have something to do. */
export const nudge = () => db()`
  insert into emails (dedupe_key, account_id, kind, data)
  select 'still_to_finish:' || c.id, c.id, 'still_to_finish', jsonb_build_object('path', '/coach/dashboard', 'left', concat_ws(',', case when not c.payout_submitted then 'payout' end, case when a.phone_verified_at is null then 'phone' end, case when c.profile_done_at is null then 'profile' end))
  from coaches c join accounts a on a.id = c.id
  where c.status = 'approved' and c.approved_at < now() - ${LIMITS.nudge} * interval '1 millisecond' and a.suspended_at is null and a.deletion_requested_at is null
    and (not c.payout_submitted or a.phone_verified_at is null or c.profile_done_at is null)
    and not exists (select from emails e where e.dedupe_key = 'still_to_finish:' || c.id) on conflict do nothing`;
