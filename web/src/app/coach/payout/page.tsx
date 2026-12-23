import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Blank, Skeleton } from '@/components/Notice';
import { Retry } from '@/components/Retry';
import { Shell } from '@/components/Shell';
import { inWords, LIMITS } from '@/lib/time';
import { canSetUpPayouts, emailsLink, getPayout, lookAtPayout } from '@/lib/payouts';
import { COMMISSION, percent } from '@/lib/money';
import { inCountry } from '@/lib/people';
import { PROVIDER_NAMES } from '@/lib/services/payments';
import { SUPPORT_EMAIL } from '@/lib/terms';
import { rehearse, requireViewer } from '@/lib/viewer';
import { Act } from '../../sessions/forms';
import s from '../coach.module.css';
import { goSetUp, goToMoney } from './actions';

export const metadata: Metadata = { title: 'Payouts' };
/** Setting up payouts with Stripe or Xendit, and how that stands. The setting up itself happens on their site. */
export default async function PayoutPage() {
  const viewer = await requireViewer('/coach/payout');
  if (!viewer.coach) redirect('/coach/apply');
  return (
    <Shell viewer={viewer} narrow>
      <p className={s.back}><TextLink quiet href="/coach/dashboard">Back to Coach dashboard</TextLink></p>
      <h1>Payouts</h1>
      <div className={s.state}><Suspense fallback={<div role="status" aria-label="Loading your payouts"><Card lit><div className={s.now}><Skeleton w="50%" h={20} /><Skeleton /><Skeleton w="80%" /><Skeleton w={180} h={44} /></div></Card></div>}><Body who={viewer.id} /></Suspense></div>
    </Shell>
  );
}

async function load(who: string) {
  await rehearse();
  // Someone just back from the provider is often here before its message. If it can't be asked now, what we knew still stands.
  await lookAtPayout(who).catch((e: unknown) => console.error(e));
  return (await getPayout(who))!;
}
async function Body({ who }: { who: string }) {
  const p = await load(who).catch((e: unknown) => { console.error(e); return null; });
  if (!p) return <div role="alert"><Blank mascot title="We couldn’t load your payouts" action={<Retry />}>Something went wrong on our side. Nothing has changed.</Blank></div>;
  if (!canSetUpPayouts(p)) redirect('/coach/dashboard');
  const them = PROVIDER_NAMES[p.provider], mailed = emailsLink(p), home = <p className={s.text}>Payouts go to a bank account in <b>{inCountry(p.country)}</b>. {p.status === 'not_started' ? 'Once you start, your country can’t be changed on Harbourly.' : 'Your country can’t be changed here any more.'} To change it, write to {SUPPORT_EMAIL}.</p>;
  const state = (title: string, words: ReactNode, action?: ReactNode) => <><Card lit as="section"><div className={s.now}><h2 className={s.title}>{title}</h2><div className={s.text}>{words}</div>{action}</div></Card>{home}</>;
  if (p.status === 'verified') return state('Your payouts are set up', <p>You’re paid through {them} after each session, once the gamer confirms it or {inWords(LIMITS.autoRelease)} have passed. Harbourly keeps {percent(COMMISSION)} of your price.</p>, <Act action={goToMoney} look="secondary" label={`Open ${them}`} busyLabel="Opening…" />);
  if (p.status === 'failed') return state('Your payout account couldn’t be verified', <><p>{them} couldn’t confirm your ID or your bank account. {mailed && `Log in at ${them} to see what it needs. `}Often a clearer photo of your ID is enough, or a bank account in your own name.</p><p>If you can’t get through, write to {SUPPORT_EMAIL}.</p></>, !mailed && <Act action={goSetUp} label="Try again" busyLabel={`Opening ${them}…`} />);
  if (p.submitted) return state(`${them} is checking your details`, <p>This is often done within minutes, but it can take a few days. There’s nothing more for you to do here, and you can finish your profile in the meantime.</p>, <ButtonLink look="secondary" href="/coach/dashboard">Back to Coach dashboard</ButtonLink>);
  if (p.status === 'in_progress') return mailed
    ? state(`Look for an email from ${them}`, <><p>{them} has sent a link to <b>{p.email}</b>. Open it to prove who you are and add your bank account. This page follows along by itself, within about an hour.</p><p>If it isn’t there, look in your spam folder, or write to {SUPPORT_EMAIL}.</p></>)
    : state(`Finish setting up with ${them}`, <p>{them} still needs something from you before you can be paid.</p>, <Act action={goSetUp} label="Carry on" busyLabel={`Opening ${them}…`} />);
  return state(`Set up payouts with ${them}`, <>
    <p>{them} is our payment partner. It checks who you are and pays you, on its own site. Have these ready:</p>
    <ul className={s.needs}><li><b>A government ID</b>{them} may ask for a photo of you as well.</li><li><b>A bank account in {inCountry(p.country)}</b>In your own name.</li></ul>
    <p>Harbourly doesn’t see your ID or your bank details, only whether you passed.</p>
  </>, <Act action={goSetUp} label={`Continue to ${them}`} busyLabel={`Opening ${them}…`} />);
}
