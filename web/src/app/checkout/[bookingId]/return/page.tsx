import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { HoldClock } from '@/components/HoldClock';
import { Avatar } from '@/components/Person';
import { Shell } from '@/components/Shell';
import { imageUrl } from '@/lib/images';
import { formatExact } from '@/lib/money';
import { PROVIDER_NAMES } from '@/lib/services/payments';
import { canReschedule, DAY, formatSession, formatTime, HOUR, inWords, joinOpensAt, LIMITS } from '@/lib/time';
import { bookHref } from '../../../coaches/[username]/book/href';
import s from '../checkout.module.css';
import { Ended } from '../Ended';
import { ChooseAnother } from '../forms';
import { loadCheckout } from '../load';
import { Watch } from './Watch';

export const metadata: Metadata = { title: 'Your payment' };
/** Where the provider sends people back to. It only shows how things stand: coming here never confirms a booking. */
export default async function Return({ params, searchParams }: PageProps<'/checkout/[bookingId]/return'>) {
  const id = (await params).bookingId, { viewer, b, late, currency } = await loadCheckout(id, `/checkout/${id}/return`);
  const zone = viewer.zone, now = new Date(), when = formatTime(b.startsAt, zone);
  if (b.status === 'expired') return <Shell viewer={viewer} focus narrow><Ended b={b} zone={zone} currency={currency} /></Shell>;

  if (b.status === 'confirmed') return (
    <Shell viewer={viewer} focus narrow>
      <h1>You’re booked with {b.coach}</h1>
      <p className={s.lead}>We’re emailing the details to you and to {b.coach}.</p>
      <div className={s.booked}>
        <Card lit as="section">
          <h2 className={s.title}>Your session</h2>
          <p className={s.with}><Avatar name={b.coach} src={imageUrl(b.coachAvatar)} size={44} /><span><b>{b.coach}</b><small>@{b.coachUsername}</small></span></p>
          <dl className={s.facts}>
            <div><dt>Game</dt><dd>{b.game}</dd></div>
            <div><dt>Time</dt><dd>{formatSession(b.startsAt, zone)}</dd></div>
            <div><dt>Length</dt><dd>1 hour, just the two of you</dd></div>
            <div><dt>Paid</dt><dd>{formatExact(b.total, currency)}</dd></div>
          </dl>
          <p className={s.small}>Held until you confirm the session went ahead.</p>
          <div className={s.buttons}>
            <ButtonLink href={`/sessions/${b.id}`}>View session</ButtonLink>
            <ButtonLink look="secondary" href="/dashboard">Back to dashboard</ButtonLink>
          </div>
          <p className={s.again}><TextLink href={bookHref(b.coachUsername, b.gameId)}>Book another time with {b.coach}</TextLink></p>
        </Card>
        <section>
          <h2 className={s.title}>What happens next</h2>
          <ul className={s.next}>
            <li>We’ll email you a reminder {b.startsAt.getTime() - now.getTime() > DAY ? `${inWords(DAY)} and ${inWords(HOUR)}` : inWords(HOUR)} before the session.</li>
            <li>You can join from {formatTime(joinOpensAt(b.startsAt), zone)}, {inWords(LIMITS.joinOpens)} before the start. To share your screen, join from a computer.</li>
            <li>After the session, confirm it went ahead and {b.coach} is paid. If something went wrong, report a problem instead.</li>
            <li>Need to change it? From the session page, {canReschedule(now, b.startsAt) && <>request a new time up to {inWords(LIMITS.rescheduleUntil)} before, or </>}cancel for a full refund up to {inWords(LIMITS.fullRefundUntil)} before.</li>
          </ul>
        </section>
      </div>
    </Shell>
  );

  if (!late && b.payment !== 'open') redirect(`/checkout/${id}`);
  // They came back early. That's all the address says, and they may have paid in another tab, so promise nothing about the money.
  if (!late && (await searchParams).stopped === '1') return (
    <Shell viewer={viewer} focus narrow>
      <div className={s.middle}>
        <h1>You haven’t finished paying</h1>
        <p className={s.text}>Your time with {b.coach}, <b>{when}</b>, is still held, so you can go back and pay. If you did pay, wait here: this page changes as soon as it’s confirmed.</p>
        <HoldClock left={b.holdEnds.getTime() - now.getTime()} soon={LIMITS.holdEndsSoon} label="Your time is held while you pay" soonLabel={`Less than ${inWords(LIMITS.holdEndsSoon)} left to pay. After that, the time is released.`} />
        <div className={s.buttons}><ButtonLink href={`/checkout/${id}`}>Go back and pay</ButtonLink><ChooseAnother id={id} /></div>
      </div>
      <Watch />
    </Shell>
  );
  return (
    <Shell viewer={viewer} focus narrow>
      <div className={s.middle} aria-busy="true">
        <span className={s.spinner} aria-hidden="true" />
        <h1>Confirming your payment</h1>
        <p className={s.text}>{PROVIDER_NAMES[b.provider]} is confirming your payment. This usually takes a few seconds, so keep this page open.</p>
        <p className={s.text}>{b.game} with {b.coach}, <b>{when}</b></p>
        <div className={s.text}><Watch slow="This is taking longer than usual. You can leave this page: we’ll email you as soon as it’s settled. Please don’t pay again." /></div>
        {!late && <p><TextLink quiet href={`/checkout/${id}`}>I haven’t paid yet</TextLink></p>}
      </div>
    </Shell>
  );
}
