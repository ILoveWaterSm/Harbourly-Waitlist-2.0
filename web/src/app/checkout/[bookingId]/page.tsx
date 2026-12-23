import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Card } from '@/components/Card';
import { HoldClock } from '@/components/HoldClock';
import { Notice } from '@/components/Notice';
import { Avatar } from '@/components/Person';
import { Shell } from '@/components/Shell';
import { imageUrl } from '@/lib/images';
import { formatExact, percent, PLATFORM_FEE, settle } from '@/lib/money';
import { PROVIDER_NAMES } from '@/lib/services/payments';
import { canReschedule, formatSession, inWords, LIMITS } from '@/lib/time';
import s from './checkout.module.css';
import { Ended } from './Ended';
import { ChooseAnother, PayButton } from './forms';
import { loadCheckout } from './load';

export const metadata: Metadata = { title: 'Review and pay' };
export default async function Checkout({ params, searchParams }: PageProps<'/checkout/[bookingId]'>) {
  const id = (await params).bookingId, { viewer, b, late, currency } = await loadCheckout(id, `/checkout/${id}`);
  if (late || b.status === 'confirmed') redirect(`/checkout/${id}/return`);
  if (b.status === 'expired') return <Shell viewer={viewer} focus narrow><Ended b={b} zone={viewer.zone} currency={currency} /></Shell>;

  const now = new Date(), failed = (await searchParams).failed === '1' || b.payment === 'failed', money = (n: number) => formatExact(n, currency);
  return (
    <Shell viewer={viewer} focus narrow>
      <h1>Review and pay</h1>
      <p className={s.lead}>Check your booking, then pay on a secure page. You’ll come straight back here.</p>
      <div className={s.top}>
        {failed && <Notice warn title="Your payment didn’t go through">You haven’t been charged. Try again with the same or a different payment method.</Notice>}
        <HoldClock left={b.holdEnds.getTime() - now.getTime()} soon={LIMITS.holdEndsSoon} label={failed ? 'Still held, so you can try again' : 'Your time is held while you pay'}
          soonLabel={`Less than ${inWords(LIMITS.holdEndsSoon)} left to pay. After that, the time is released.`} />
      </div>
      <div className={s.split}>
        <div className={s.left}>
          <section>
            <h2 className={s.title}>Your session</h2>
            <p className={s.with}><Avatar name={b.coach} src={imageUrl(b.coachAvatar)} size={44} /><span><b>{b.coach}</b><small>@{b.coachUsername}</small></span></p>
            <dl className={s.facts}>
              <div><dt>Game</dt><dd>{b.game}</dd></div>
              <div><dt>Time</dt><dd>{formatSession(b.startsAt, viewer.zone)}</dd></div>
              <div><dt>Length</dt><dd>1 hour, just the two of you</dd></div>
            </dl>
          </section>
          <section>
            <h2 className={s.title}>How your payment is held</h2>
            <ol className={s.steps}>
              <li><b>You pay now.</b> Harbourly holds the payment. {b.coach} isn’t paid yet.</li>
              <li><b>You have the session</b> in Harbourly, with a call, chat and screen share.</li>
              <li><b>You confirm it went ahead</b>, and {b.coach} is paid. If you do nothing for {inWords(LIMITS.autoRelease)}, it’s confirmed automatically. If something went wrong, report a problem instead.</li>
            </ol>
          </section>
        </div>
        <Card lit as="section">
          <h2 className={s.title}>Payment</h2>
          <dl className={s.sums}>
            <div><dt>{b.coach}’s price</dt><dd>{money(b.price)}</dd></div>
            <div><dt>Platform fee ({percent(PLATFORM_FEE)})</dt><dd>{money(b.fee)}</dd></div>
            <div className={s.total}><dt>Total</dt><dd>{money(b.total)}</dd></div>
          </dl>
          {b.currency !== viewer.currency && <p className={s.small}>Charged in {b.currency}. Your bank converts {money(b.total)} to {viewer.currency}.</p>}
          <div className={s.rule}>
            <p>Cancel up to {inWords(LIMITS.fullRefundUntil)} before the start for a full refund of <b>{money(b.total)}</b>.</p>
            <p>Cancel later, or don’t join within {inWords(LIMITS.noShowAfter)} of the start, and <b>{money(settle.split(b.price).gamerRefund)}</b> is refunded.</p>
            {!canReschedule(now, b.startsAt) && <p>This session starts in under {inWords(LIMITS.rescheduleUntil)}, so its time can’t be moved.</p>}
          </div>
          <PayButton id={b.id} />
          <p className={s.under}>You’ll pay on {PROVIDER_NAMES[b.provider]}’s secure page.</p>
          <div className={s.under}><ChooseAnother id={b.id} /></div>
        </Card>
      </div>
    </Shell>
  );
}
