import Link from 'next/link';
import { ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { HoldClock } from '@/components/HoldClock';
import { Avatar } from '@/components/Person';
import { Status } from '@/components/Status';
import { TimeLeft } from '@/components/TimeLeft';
import type { Todo } from '@/lib/dashboard';
import { imageUrl } from '@/lib/images';
import { formatExact, type Currency } from '@/lib/money';
import { sessionPath, type Row } from '@/lib/sessions';
import { endOf, formatClock, formatDay, formatSession, formatTime, LIMITS, inWords, zoneName } from '@/lib/time';
import { ChooseAnother } from '../checkout/[bookingId]/forms';
import s from './dashboard.module.css';

type Props = { zone: string; now: Date; currencies: Map<string, Currency> };
/** The To do box: what's waiting on the gamer, soonest first. Only the first entry's button is green. `most` leaves the rest for the To do page. */
export function TodoBox({ items, most = Infinity, level, ...props }: Props & { items: Todo[]; most?: number; level: 2 | 3 }) {
  const more = items.length - most;
  if (!items.length) return <Card lit><p className={s.quiet}><b>Nothing needs you right now</b>Payments to finish, new times to answer, sessions to confirm and reviews to leave show here when they’re waiting on you.</p></Card>;
  return (
    <Card lit flush>
      <ul>{items.slice(0, most).map((t, i) => <li key={t.kind === 'review' ? 'review' : t.b.id} className={s.item}><Item t={t} first={i === 0} level={level} {...props} /></li>)}</ul>
      {more > 0 && <p className={s.foot}><span>{more} more to do</span><TextLink href="/dashboard/to-do">View all</TextLink></p>}
    </Card>
  );
}

export function Who({ b, zone, children }: { b: Row; zone: string; children?: React.ReactNode }) {
  return <div className={s.with}><Avatar name={b.name} src={imageUrl(b.avatar)} size={40} /><p><b>{b.name}</b><small>{b.game}, {formatSession(b.startsAt, zone)}</small></p>{children}</div>;
}
export function Head({ title, status, note, level }: { title: string; status: Row['status']; note?: string; level: 2 | 3 }) {
  const H = `h${level}` as const;
  return <div className={s.head}><H>{title}</H><Status status={status} note={note} /></div>;
}

function Item({ t, first, level, zone, now, currencies }: Props & { t: Todo; first: boolean; level: 2 | 3 }) {
  const look = first ? 'primary' : 'secondary';
  if (t.kind === 'review') {
    const one = t.all.length === 1 ? t.all[0]! : null;
    return (
      <>
        <Head title={one ? `How was your session with ${one.name}?` : 'How were your sessions?'} status="completed" level={level} />
        <p>Your review helps other gamers choose. It’s shown on the coach’s profile with your username.</p>
        {one ? <><Who b={one} zone={zone} /><div className={s.buttons}><ButtonLink look={look} href={sessionPath('gamer', one.id)}>Leave a review</ButtonLink><span>You can review until {formatDay(one.by, zone)}.</span></div></>
          : <ul className={s.reviews}>{t.all.map((b) => <li key={b.id}><Who b={b} zone={zone} /><p><Link href={sessionPath('gamer', b.id)} aria-label={`Leave a review for ${b.name}, ${formatDay(b.startsAt, zone)}`}>Leave a review</Link><small>until {formatDay(b.by, zone)}</small></p></li>)}</ul>}
      </>
    );
  }
  const { b } = t, view = sessionPath('gamer', b.id);
  switch (t.kind) {
    case 'join': return (
      <>
        <Head title={now < b.startsAt ? `Your session with ${b.name} is about to start` : `Your session with ${b.name} is on`} status={b.status} level={level} />
        <Who b={b} zone={zone} />
        <div className={s.buttons}><ButtonLink look={look} href={`${view}/live`}>Join session</ButtonLink><ButtonLink look="secondary" href={view}>View session</ButtonLink><span>Until {formatClock(endOf(b.startsAt), zone)} {zoneName(zone)}</span></div>
      </>
    );
    case 'pay': return (
      <>
        <Head title="Finish paying to book this time" status={b.status} level={level} />
        <p>{b.name}’s time is held for you until {formatClock(b.holdEnds, zone)} {zoneName(zone)}. After that it’s released.</p>
        <Who b={b} zone={zone}><b className={s.price}>{formatExact(b.total, currencies.get(b.currency)!)}</b></Who>
        <HoldClock left={b.holdEnds.getTime() - now.getTime()} soon={LIMITS.holdEndsSoon} label="Your time is held while you pay" soonLabel={`Less than ${inWords(LIMITS.holdEndsSoon)} left to pay. After that, the time is released.`} />
        <div className={s.buttons}><ButtonLink look={look} href={`/checkout/${b.id}`}>Continue to payment</ButtonLink><ChooseAnother id={b.id} /></div>
      </>
    );
    case 'confirm': return (
      <>
        <Head title="Did the session go ahead?" status={b.status} level={level} />
        <p>Confirm it and {b.name} is paid. If something went wrong, report a problem instead and the payment stays held.</p>
        <Who b={b} zone={zone} />
        <p>{b.name} is paid automatically on <b>{formatTime(t.by, zone)}</b>, <TimeLeft left={t.by.getTime() - now.getTime()} /> from now.</p>
        <div className={s.buttons}><ButtonLink look={look} href={`${view}?step=confirm`}>Confirm session</ButtonLink><ButtonLink look="secondary" href={`${view}/report`}>Report a problem</ButtonLink></div>
      </>
    );
    case 'respond': return (
      <>
        <Head title={`${b.name} reported a problem`} status={b.status} level={level} />
        <p>{t.reason}. You can send one response before the team decides. The payment stays held until then.</p>
        <Who b={b} zone={zone} />
        <p>Respond by <b>{formatTime(t.by, zone)}</b>, <TimeLeft left={t.by.getTime() - now.getTime()} /> from now. After that, the team decides without it.</p>
        <div className={s.buttons}><ButtonLink look={look} href={`${view}/respond`}>Read and respond</ButtonLink><ButtonLink look="secondary" href={view}>View session</ButtonLink></div>
      </>
    );
    case 'move': return (
      <>
        <Head title={`${b.name} asked to move this session`} status={b.status} note="Reschedule requested" level={level} />
        <p>Pick one of the new times, or decline and keep {formatTime(b.startsAt, zone)}.</p>
        <Who b={b} zone={zone} />
        <ul className={s.offers} aria-label="New times">{b.offered!.map((d) => <li key={+d}>{formatSession(d, zone)}</li>)}</ul>
        <p>Reply by <b>{formatTime(t.by, zone)}</b>, <TimeLeft left={t.by.getTime() - now.getTime()} /> from now. If you don’t, your current time stays.</p>
        <div className={s.buttons}><ButtonLink look={look} href={view}>Choose or decline</ButtonLink></div>
      </>
    );
  }
}
