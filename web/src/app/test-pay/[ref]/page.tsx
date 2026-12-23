import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { Button, ButtonLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { db } from '@/lib/db';
import { pretendToPay, type PretendPage } from '@/lib/services/payments.standin';
import { standInsAllowed } from '@/lib/services/standin';
import s from '../../checkout/[bookingId]/checkout.module.css';

export const metadata: Metadata = { title: 'Pretend payment', robots: 'noindex' };

/** `send` is whether the provider's message goes out before the browser goes back, or never. */
async function payHere(ref: string, send: boolean) {
  'use server';
  if (!standInsAllowed()) notFound();
  const done = await pretendToPay(ref);
  if (!done) redirect(`/test-pay/${ref}`);
  if (send) await fetch(`http://${(await headers()).get('host')}/api/payments/test`, { method: 'POST', body: done.body, headers: done.headers });
  redirect(done.doneUrl);
}

/** Stands in for the page on Stripe or Xendit. Not there on the live site. */
export default async function PretendPayment({ params }: PageProps<'/test-pay/[ref]'>) {
  if (!standInsAllowed()) notFound();
  const { ref } = await params;
  const [p] = await db()<PretendPage[]>`select * from standin.payments where ref = ${ref}`;
  if (!p) notFound();
  return (
    <main className={s.middle}>
      <Card>
        <h1>Pretend payment page</h1>
        <p className={s.lead}>{p.title}</p>
        <p className={s.lead}>{(p.amount / 100).toFixed(2)} {p.currency}</p>
        {p.status === 'open' ? (
          <div className={s.buttons}>
            <form action={payHere.bind(null, ref, true)}><Button type="submit">Pay</Button></form>
            <form action={payHere.bind(null, ref, false)}><Button type="submit" look="secondary">Pay, but hold back the message</Button></form>
            <ButtonLink look="secondary" href={p.stopped_url}>Go back without paying</ButtonLink>
          </div>
        ) : <p className={s.lead}>This page is closed ({p.status}).</p>}
      </Card>
    </main>
  );
}
