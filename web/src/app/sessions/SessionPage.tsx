import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache, Suspense } from 'react';
import { ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { HoldClock } from '@/components/HoldClock';
import { Blank, Notice, Skeleton } from '@/components/Notice';
import { Avatar, Flag } from '@/components/Person';
import { Retry } from '@/components/Retry';
import { Shell } from '@/components/Shell';
import { Status } from '@/components/Status';
import { TimeLeft } from '@/components/TimeLeft';
import { getHours, getReference } from '@/lib/coaches';
import { imageUrl } from '@/lib/images';
import { getChat } from '@/lib/live';
import { MOST_OFFERS, stillPossible } from '@/lib/manage';
import { formatExact, payout, percent, PLATFORM_FEE, settle } from '@/lib/money';
import { getReports, paymentReportUntil } from '@/lib/reports';
import { PROVIDER_NAMES } from '@/lib/services/payments';
import { getSession, sessionPath, tidyHold, type Role, type Session } from '@/lib/sessions';
import {
  canJoin, canOffer, canReschedule, cancelResult, DAY, endOf, formatClock, formatDay, formatSession, formatTime, freeTimes, HOUR, inWords, joinOpensAt, LIMITS, replyBy, weeksOf, zoneDifference, zoneName,
} from '@/lib/time';
import { rehearse, requireViewer } from '@/lib/viewer';
import { ChooseAnother } from '../checkout/[bookingId]/forms';
import { bookHref } from '../coaches/[username]/book/href';
import { answer, ask, cancel, keep, withdraw } from './actions';
import { Act, AnswerForm, MoveForm } from './forms';
import { Lines } from './[id]/live/Lines';
import { Completed, Pending } from './After';
import { Panel, type Seen } from './Panel';
import { PaymentProblem, Problem } from './Problem';
import s from './sessions.module.css';

const find = cache(async (role: Role, id: string) => {
  const viewer = await requireViewer(sessionPath(role, id));
  if (role === 'gamer') await tidyHold(viewer.id);
  return { viewer, b: await getSession(viewer.id, role, id) ?? notFound() };
});
export async function sessionTitle(role: Role, params: Promise<{ id: string }>): Promise<Metadata> {
  return { title: `Session with ${(await find(role, (await params).id)).b.name}` };
}

/** Session detail, for the gamer or the coach. `step` opens cancelling or asking for a new time, where that is still possible. */
export async function SessionPage({ role, id, step }: { role: Role; id: string; step: unknown }) {
  const { viewer, b } = await find(role, id), [{ currencies }, reports] = await Promise.all([getReference(viewer.id), getReports(viewer.id, id)]);
  const open = b.status === 'confirmed' && b.request?.status === 'open';
  const seen: Seen = { b, viewer, role, currency: currencies.get(b.currency)!, now: new Date(), path: sessionPath(role, id), reports };
  return (
    <Shell viewer={viewer}>
      <p className={s.back}><TextLink quiet href={role === 'coach' ? '/coach/sessions' : '/sessions'}>Back to {role === 'coach' ? 'Coach sessions' : 'My sessions'}</TextLink></p>
      <div className={s.head}>
        <h1>Session with {b.name}</h1>
        <Status status={b.status} note={open ? 'Reschedule requested' : undefined} />
      </div>
      <p className={s.lead}>{b.game}, {formatSession(b.startsAt, viewer.zone)}</p>
      <div className={s.split}>
        <div className={s.left}><PaymentProblem {...seen} settled={false} /><Suspense key={String(step)} fallback={<Card lit><Skeleton w="50%" h={20} /><p className={s.gap}><Skeleton /></p><Skeleton w="70%" /></Card>}><Main {...seen} step={step} /></Suspense><PaymentProblem {...seen} settled />{!AHEAD.includes(b.status) && <Suspense fallback={null}><SavedChat {...seen} /></Suspense>}</div>
        <aside className={s.side}><Facts {...seen} /><Money {...seen} /></aside>
      </div>
    </Shell>
  );
}

async function Main({ step, ...seen }: Seen & { step: unknown }) {
  try { await rehearse(); } catch (e) {
    console.error(e);
    return <div role="alert"><Blank mascot title="We couldn’t load this session" action={<Retry />}>Something went wrong on our side. Your booking and payment aren’t affected.</Blank></div>;
  }
  const { b, viewer, role, now, path, currency } = seen, zone = viewer.zone, r = b.request, when = formatTime(b.startsAt, zone), gamer = role === 'gamer';
  if (b.status !== 'confirmed') return <Other {...seen} step={step} />;
  if (now >= endOf(b.startsAt)) return <Panel title="The session is over"><p>{gamer ? 'In a moment you can say here whether it went ahead.' : `In a moment ${b.name} can confirm it went ahead.`}</p></Panel>;

  const open = r?.status === 'open' ? r : null, movable = !b.movedFrom && !open && canReschedule(now, b.startsAt);
  const mayLeave = gamer && r?.by === 'coach' && r.status === 'declined' && !r.kept, result = cancelResult(now, b.startsAt, role, mayLeave);
  const half = gamer ? settle.split(b.price, b.rate).gamerRefund : 0, money = (n: number) => formatExact(n, currency);

  if (step === 'cancel' && result) {
    const today = b.startsAt.getTime() - now.getTime() < DAY, late = !canReschedule(now, b.startsAt);
    return (
      <Panel title={`Cancel your session with ${b.name}?`}>
        <p>It’s {b.startsAt.getTime() - now.getTime() < HOUR ? <>in <TimeLeft left={b.startsAt.getTime() - now.getTime()} /></> : <>on {when}</>}. This can’t be undone.</p>
        {gamer && <Refund b={b} result={result} money={money} />}
        <p>{gamer
          ? <>{result === 'refunded' ? 'You get everything back.' : `Inside the last hour, ${b.name} is paid the other half of their price for keeping the time free.`} Refunded to the way you paid{b.currency !== viewer.currency && `; your bank converts it to ${viewer.currency}`}.</>
          : <>{b.name} is refunded in full, including the platform fee, and you aren’t paid.{today && late && ` Because it’s less than ${inWords(LIMITS.rescheduleUntil)} before the start, it counts like not showing up on your coach account.`}</>} We’ll tell {b.name} straight away.</p>
        <div className={s.buttons}>
          <ButtonLink look="secondary" scroll={false} href={path}>Keep booking</ButtonLink>
          <Act action={cancel.bind(null, role, b.id, result)} look="warning" label="Cancel booking" busyLabel="Cancelling…" />
        </div>
      </Panel>
    );
  }
  if (step === 'move' && movable) return <Move {...seen} />;

  return (
    <>
      {r?.by === role && r.status === 'declined' && <Notice title={`${b.name} declined your request`}>None of the times you offered worked for {b.name}, so your session stays on {when}.</Notice>}
      {r?.by === role && r.status === 'expired' && <Notice title="Your request ran out">{b.name} didn’t reply by {formatTime(r.replyBy, zone)}, so your session stays on {when}.</Notice>}
      {open && open.by !== role ? (
        <Panel title={`${b.name} asked to move this session`}>
          <p>Pick one of these times, or decline and keep {when}.{!gamer && ' They’re held in your calendar until you reply.'}</p>
          <p>Reply by <b>{formatTime(open.replyBy, zone)}</b>. You have <TimeLeft left={open.replyBy.getTime() - now.getTime()} /> left. If you don’t reply, the current time stays.</p>
          <AnswerForm action={answer.bind(null, role, b.id, open.id)} times={open.offered.map((t) => ({ at: t.toISOString(), label: formatSession(t, zone), late: !stillPossible(now, t) }))} />
        </Panel>
      ) : open ? (
        <Panel title={`Waiting for ${b.name} to reply`}>
          <p>You asked to move this session to {open.offered.length > 1 ? 'one of these times' : 'this time'}. Until {b.name} replies, it stays on {when}.</p>
          <ul className={s.times}>{open.offered.map((t) => <li key={t.getTime()}>{formatSession(t, zone)}</li>)}</ul>
          <p>{b.name} has until <b>{formatTime(open.replyBy, zone)}</b> to reply, <TimeLeft left={open.replyBy.getTime() - now.getTime()} /> from now.</p>
          <Act action={withdraw.bind(null, role, b.id, open.id)} look="secondary" label="Withdraw request" busyLabel="Withdrawing…" />
        </Panel>
      ) : mayLeave && r && result ? (
        <Panel title="Keep your original time?">
          <p>You declined {b.name}’s times, and we’ve told {b.name}. Because {b.name} asked to move the session, you can keep {when} or cancel for a full refund.</p>
          <Refund b={b} result={result} money={money} />
          <div className={s.buttons}>
            <Act action={keep.bind(null, b.id, r.id)} label="Keep original time" busyLabel="Keeping it…" />
            <ButtonLink look="secondary" scroll={false} href={`${path}?step=cancel`}>Cancel booking</ButtonLink>
          </div>
        </Panel>
      ) : <Join {...seen} />}
      {result && !mayLeave && <Card as="section">
        <h2 className={s.title}>Need to change something?</h2>
        <div className={s.text}>
          {open && open.by !== role && gamer ? <p>If none of {b.name}’s times work, decline them. You can then keep your time, or cancel for a full refund, including the platform fee.</p> : <>
            {!open && <p>{b.movedFrom ? 'This session has already been moved once, so it can’t be moved again.'
              : movable ? <>Request a new time until <b>{formatTime(new Date(b.startsAt.getTime() - LIMITS.rescheduleUntil), zone)}</b>, {inWords(LIMITS.rescheduleUntil)} before the session.</>
              : `New times closed ${inWords(LIMITS.rescheduleUntil)} before the session, so the time can’t be moved.`}</p>}
            <p>{!gamer ? `You can cancel at any time before the start, and ${b.name} is refunded in full.`
              : result === 'refunded' ? <>Cancel for a full refund of {money(b.total!)} until <b>{formatTime(new Date(b.startsAt.getTime() - LIMITS.fullRefundUntil), zone)}</b>. After that, {money(half)} is refunded.</>
              : `You can still cancel, with ${money(half)} refunded. Inside the last hour, ${b.name} is paid the other half of their price.`}
              {open && (open.by === role ? ' Cancelling also withdraws your request.' : ' Cancelling also ends the request.')}</p>
            <div className={s.buttons}>
              {movable && <ButtonLink look="secondary" scroll={false} href={`${path}?step=move`}>Request a new time</ButtonLink>}
              <TextLink quiet scroll={false} href={`${path}?step=cancel`}>Cancel booking</TextLink>
            </div>
          </>}
        </div>
      </Card>}
    </>
  );
}

const AHEAD = ['pending_payment', 'expired', 'confirmed', 'in_session'];
/** What was said in the session, to read again. */
async function SavedChat({ b, viewer }: Seen) {
  const said = await getChat(viewer.id, b.id);
  return said.length > 0 && <Card as="section"><details className={s.saved}><summary>Session chat</summary><ul><Lines said={said} name={b.name} zone={viewer.zone} /></ul></details></Card>;
}

function Refund({ b, result, money }: { b: Session; result: 'refunded' | 'split'; money: (n: number) => string }) {
  const back = result === 'refunded' ? b.total! : settle.split(b.price, b.rate).gamerRefund;
  return (
    <dl className={s.sums}>
      <div><dt>{result === 'refunded' ? `${b.name}’s price` : `Half of ${b.name}’s price`}</dt><dd>{money(result === 'refunded' ? b.price : back)}</dd></div>
      <div><dt>{result === 'refunded' ? 'Platform fee' : 'Platform fee, not refundable'}</dt><dd>{money(b.fee!)}</dd></div>
      <div className={s.total}><dt>You get back</dt><dd>{money(back)}</dd></div>
    </dl>
  );
}

function Join({ b, viewer, now }: Seen) {
  const zone = viewer.zone, opens = joinOpensAt(b.startsAt), left = b.startsAt.getTime() - now.getTime(), ready = canJoin(now, b.startsAt), clock = (d: Date) => `${formatClock(d, zone)} ${zoneName(zone)}`;
  const reminders = LIMITS.reminders.filter((ms) => left > ms).map(inWords);
  return (
    <Panel title={left <= 0 ? `Your session is on until ${clock(endOf(b.startsAt))}` : ready ? 'Your session is about to start' : left < DAY ? `Starts ${formatDay(b.startsAt, zone) === formatDay(now, zone) ? 'today' : 'tomorrow'} at ${clock(b.startsAt)}` : `Join opens ${inWords(LIMITS.joinOpens)} before the start`}>
      <p>{ready ? 'Join now. You can chat while you wait for the other person.' : <>You can join from <b>{formatTime(opens, zone)}</b>{left < DAY && `, ${inWords(LIMITS.joinOpens)} before the start`}.{reminders.length > 0 && ` We’ll email you a reminder ${reminders.join(' and ')} before.`}</>}</p>
      <div className={s.buttons}>
        {ready ? <ButtonLink href={`/sessions/${b.id}/live`}>Join session</ButtonLink> : <><button type="button" className={s.wait} disabled>Join session</button><span>Opens in <TimeLeft left={opens.getTime() - now.getTime()} /></span></>}
      </div>
      <p>Screen sharing needs a computer. On a phone you can talk, chat and watch.</p>
    </Panel>
  );
}

async function Move({ b, viewer, role, now, path }: Seen) {
  const zone = viewer.zone, coachZone = role === 'coach' ? zone : b.zone, hours = (await getHours(viewer.id, [b.coachId])).get(b.coachId)!;
  const free = freeTimes(hours.weekly, coachZone, hours.taken, now).filter((t) => canOffer(now, t)), whose = role === 'coach' ? 'your' : `${b.name}’s`;
  if (!free.length) return (
    <Panel title="Request a new time">
      <p>There are no other free times in {role === 'coach' ? 'your' : `${b.name}’s`} calendar in the next 4 weeks, so the session stays on {formatTime(b.startsAt, zone)}.</p>
      <div className={s.buttons}><ButtonLink look="secondary" scroll={false} href={path}>Back to the session</ButtonLink></div>
    </Panel>
  );
  return (
    <section className={s.move}>
      <h2 className={s.title}>Request a new time</h2>
      <p className={s.text}>Choose up to {MOST_OFFERS} of {whose} free times, at least {inWords(LIMITS.rescheduleUntil)} away. {b.name} picks one, or the current time stays.</p>
      <MoveForm action={ask.bind(null, role, b.id)} weeks={weeksOf(free, zone, now)} zone={zoneName(zone)} most={MOST_OFFERS} back={path} names={Object.fromEntries(free.map((t) => [t.toISOString(), formatSession(t, zone)]))}>
        <p className={s.text}>{b.name} has until <b>{formatTime(replyBy(now, b.startsAt), zone)}</b> to reply. Until then your session stays on {formatTime(b.startsAt, zone)}, and the times you offer are held.</p>
      </MoveForm>
    </section>
  );
}

/** Every status but Confirmed. */
function Other({ step, ...seen }: Seen & { step: unknown }) {
  const { b, viewer, role, now, currency } = seen, report = seen.reports.find((r) => r.about === 'session');
  const zone = viewer.zone, gamer = role === 'gamer', money = (n: number) => formatExact(n, currency), when = formatTime(b.startsAt, zone);
  const again = <ButtonLink look="secondary" href={bookHref(b.username, b.gameId)}>Book another time with {b.name}</ButtonLink>, browse = <ButtonLink look="secondary" href="/coaches">Browse coaches</ButtonLink>;
  switch (b.status) {
    case 'pending_payment': return (
      <Panel title="Finish paying to book this time">
        <p>{b.name}’s time is held for you until {formatClock(b.holdEnds, zone)} {zoneName(zone)}. After that it’s released.</p>
        <HoldClock left={b.holdEnds.getTime() - now.getTime()} soon={LIMITS.holdEndsSoon} label="Your time is held while you pay" soonLabel={`Less than ${inWords(LIMITS.holdEndsSoon)} left to pay. After that, the time is released.`} />
        <div className={s.buttons}><ButtonLink href={`/checkout/${b.id}`}>Continue to payment</ButtonLink><ChooseAnother id={b.id} /></div>
      </Panel>
    );
    case 'expired': return (
      <Panel title={b.payment === 'returned' ? 'Your payment came too late' : 'This booking wasn’t paid in time'}>
        <p>{b.payment === 'returned' ? <>Your payment arrived after {when} had been released, so you’re not booked. All of it is being refunded to the way you paid.</> : <>We hold a time for {inWords(LIMITS.hold)} while you pay. This one was released before it was paid for, and you weren’t charged.</>}</p>
        <div className={s.buttons}><ButtonLink href={bookHref(b.username, b.gameId)}>Choose another time</ButtonLink></div>
      </Panel>
    );
    case 'cancelled': {
      const me = b.cancelledBy === role, us = b.cancelledBy === 'harbourly';
      return (
        <Panel title={us ? 'The Harbourly team cancelled this session' : me ? 'You cancelled this session' : `${b.name} cancelled this session`}>
          <p>Cancelled on {formatTime(b.cancelledAt!, zone)}. {gamer
            ? me ? `We’ve told ${b.name}.` : 'You get a full refund, including the platform fee. Sorry for the change of plans.'
            : b.payout ? `It was inside the last hour, so you’re paid ${money(b.payout)}: half your price, less Harbourly’s commission.` : us ? `${b.name} is refunded in full. It doesn’t count against you.` : `${b.name} is refunded in full${me ? '.' : ', and the time is free for others to book.'}`}</p>
          {gamer && <div className={s.buttons}>{browse}{!us && again}</div>}
        </Panel>
      );
    }
    case 'in_session': return (
      <Panel title={`Your session is on until ${formatClock(endOf(b.startsAt), zone)} ${zoneName(zone)}`}>
        <p>You can join, leave and rejoin until the end.</p>
        <div className={s.buttons}><ButtonLink href={`/sessions/${b.id}/live`}>Join session</ButtonLink></div>
        <p>Screen sharing needs a computer. On a phone you can talk, chat and watch.</p>
      </Panel>
    );
    case 'pending_confirmation': return <Pending {...seen} step={step} />;
    case 'completed': return <Completed {...seen} />;
    case 'disputed': return report ? <Problem {...seen} r={report} /> : <Panel title="A problem was reported"><p>The payment stays held while the Harbourly team looks into it. You’ll both get an email with the outcome.</p></Panel>;
    case 'refunded': return report ? <Problem {...seen} r={report} /> : <Panel title="The problem is settled"><p>{gamer ? `You’re refunded in full: ${money(b.refund ?? 0)}.` : `${b.name} was refunded in full.`}</p>{gamer && <div className={s.buttons}>{browse}</div>}</Panel>;
    default: return report ? <Problem {...seen} r={report} /> : <Panel title="The problem is settled"><p>The price was split in half. {gamer ? `You’re refunded ${money(b.refund ?? 0)}.` : `Your payout is ${money(b.payout ?? 0)}.`}</p></Panel>;
  }
}

function Facts({ b, viewer, role, now }: Seen) {
  return (
    <Card as="section">
      <h2 className="sr">Session</h2>
      <div className={s.with}><Avatar name={b.name} src={imageUrl(b.avatar)} size={48} />
        <div>{role === 'gamer' ? <><b>{b.name}</b><small>@{b.username}</small></> : <><b>{b.name}</b><small><Flag code={b.country} /> {b.countryName}, {zoneDifference(b.zone, viewer.zone, now)}</small></>}</div>
      </div>
      <dl className={s.facts}>
        <div><dt>Game</dt><dd>{b.game}{role === 'gamer' && b.rank && <small>{b.rank}</small>}</dd></div>
        <div><dt>Time</dt><dd>{formatSession(b.startsAt, viewer.zone)}</dd></div>
        {b.movedFrom && <div><dt>Moved from</dt><dd>{formatTime(b.movedFrom, viewer.zone)}</dd></div>}
        <div><dt>Length</dt><dd>1 hour, just the two of you</dd></div>
      </dl>
      {role === 'gamer' && <p className={s.gap}><TextLink href={`/coaches/${b.username}`}>View {b.name}’s profile</TextLink></p>}
    </Card>
  );
}

function Money({ b, viewer, role, currency, now, path, reports }: Seen) {
  const until = paymentReportUntil(b, role, reports), mayReport = !!until && now < until && reports.every((r) => r.status === 'resolved');
  const money = (n: number) => formatExact(n, currency), own = payout(b.price, b.rate), unpaid = b.status === 'pending_payment' || b.status === 'expired';
  const held = ['confirmed', 'in_session', 'pending_confirmation'].includes(b.status);
  return (
    <Card as="section">
      <h2 className={s.title}>Payment</h2>
      <dl className={s.sums}>
        <div><dt>{role === 'gamer' ? `${b.name}’s price` : 'Your price'}</dt><dd>{money(b.price)}</dd></div>
        {role === 'gamer' ? <>
          <div><dt>Platform fee ({percent(PLATFORM_FEE)})</dt><dd>{money(b.fee!)}</dd></div>
          <div className={s.total}><dt>{unpaid ? 'Total' : 'Paid'}</dt><dd>{money(b.total!)}</dd></div>
        </> : held || b.status === 'disputed' ? <>
          <div><dt>Commission ({percent(b.rate)})</dt><dd>−{money(own.commission)}</dd></div>
          <div className={s.total}><dt>Your payout</dt><dd>{money(own.payout)}</dd></div>
        </> : <>
          {b.status === 'completed' && <div><dt>Commission ({percent(b.rate)})</dt><dd>−{money(own.commission)}</dd></div>}
          <div className={s.total}><dt>Your payout</dt><dd>{money(b.payout ?? 0)}</dd></div>
        </>}
      </dl>
      <div className={s.small}>
        {role === 'gamer' ? <>
          {!unpaid && b.currency !== viewer.currency && <p>Charged in {b.currency}. Your bank converted it to {viewer.currency}.</p>}
          {b.status === 'pending_payment' && <p>Not paid yet.</p>}
          {b.status === 'expired' && <p>{b.payment === 'returned' ? 'Your payment is being refunded.' : 'You weren’t charged.'}</p>}
          {held && <p>Held by Harbourly. {b.name} is paid once you confirm the session went ahead.</p>}
          {b.status === 'completed' && <p>Paid to {b.name}, less Harbourly’s commission.</p>}
          {b.status === 'disputed' && <p>Held while the problem is looked into.</p>}
          {!!b.refund && <p>{b.refundedAt ? `${money(b.refund)} was refunded on ${formatDay(b.refundedAt, viewer.zone)}.` : `${money(b.refund)} is being refunded.`} It can take up to 10 working days to show, depending on your bank.</p>}
        </> : <>
          {held && <p>Held by Harbourly. Paid to your {PROVIDER_NAMES[b.provider]} account when {b.name} confirms, or automatically {inWords(LIMITS.autoRelease)} after the session.</p>}
          {b.status === 'disputed' && <p>Held while the problem is looked into.</p>}
          {!!b.payout && !held && <p>{b.paidOutAt ? `Sent to your ${PROVIDER_NAMES[b.provider]} account on ${formatDay(b.paidOutAt, viewer.zone)}.` : `On its way to your ${PROVIDER_NAMES[b.provider]} account.`}</p>}
        </>}
        {mayReport && <p>Something wrong with the payment? You can report it until {formatDay(until, viewer.zone)}. <TextLink href={`${path}/report`}>Report a problem</TextLink></p>}
      </div>
    </Card>
  );
}
