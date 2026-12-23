import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { Button, ButtonLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { db } from '@/lib/db';
import type { Standing } from '@/lib/services/payout-accounts';
import { pretendToCheck, type PretendAccount } from '@/lib/services/payout-accounts.standin';
import { standInsAllowed } from '@/lib/services/standin';
import s from '../../checkout/[bookingId]/checkout.module.css';

export const metadata: Metadata = { title: 'Pretend payout setup', robots: 'noindex' };

async function decide(account: string, state: Standing, send: boolean) {
  'use server';
  if (!standInsAllowed()) notFound();
  const done = await pretendToCheck(account, state);
  if (!done) notFound();
  if (send) await fetch(`http://${(await headers()).get('host')}/api/payouts/test`, { method: 'POST', body: done.body, headers: done.headers });
  redirect(done.doneUrl);
}

/** Stands in for the pages at Stripe or Xendit where a coach proves who they are. Not there on the live site. */
export default async function PretendPayout({ params, searchParams }: PageProps<'/test-payout/[account]'>) {
  if (!standInsAllowed()) notFound();
  const { account } = await params, [a] = await db()<PretendAccount[]>`select * from standin.payout_accounts where id = ${account}`;
  if (!a) notFound();
  return (
    <main className={s.middle}>
      <Card>
        <h1>{(await searchParams).money ? 'Pretend payout dashboard' : 'Pretend payout setup'}</h1>
        <p className={s.lead}>{a.email}, {a.country}, {a.state}</p>
        <div className={s.buttons}>
          <form action={decide.bind(null, account, 'verified', true)}><Button type="submit">Pass the checks</Button></form>
          <form action={decide.bind(null, account, 'verified', false)}><Button type="submit" look="secondary">Pass, but hold back the message</Button></form>
          <form action={decide.bind(null, account, 'checking', true)}><Button type="submit" look="secondary">Send it off for checking</Button></form>
          <form action={decide.bind(null, account, 'failed', true)}><Button type="submit" look="secondary">Fail the checks</Button></form>
          <ButtonLink look="secondary" href="/coach/payout">Leave without finishing</ButtonLink>
        </div>
      </Card>
    </main>
  );
}
