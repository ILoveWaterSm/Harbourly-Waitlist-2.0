import type { ReactNode } from 'react';
import { ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Blank } from '@/components/Notice';
import { Rating, Stars } from '@/components/Rating';
import { Retry } from '@/components/Retry';
import { TimeLeft } from '@/components/TimeLeft';
import { Head, Who } from '@/app/dashboard/Todo';
import d from '@/app/dashboard/dashboard.module.css';
import { Rows } from '@/app/sessions/List';
import { getCoachDay, type CoachDay, type CoachTodo, type Trouble } from '@/lib/coach-dashboard';
import { NEW_COACH_SESSIONS } from '@/lib/application';
import type { Listing } from '@/lib/listings';
import { formatExact } from '@/lib/money';
import { PROVIDER_NAMES } from '@/lib/services/payments';
import { sessionPath, type Row } from '@/lib/sessions';
import { BOOKING_WEEKS, endOf, formatClock, formatMonth, formatSession, formatTime, formatWhen, inWords, joinOpensAt, LIMITS, zoneName } from '@/lib/time';
import { rehearse, type Viewer } from '@/lib/viewer';
import s from './live.module.css';

async function load(viewer: Viewer) { await rehearse(); return getCoachDay(viewer.id, viewer.username); }
/** The dashboard of a coach gamers can book. Each session is in one place only, the most urgent it fits. */
export async function Live({ viewer }: { viewer: Viewer }) {
  const day = await load(viewer).catch((e: unknown) => { console.error(e); return null; });
  if (!day) return <div role="alert"><Blank mascot title="We couldn’t load your dashboard" action={<Retry />}>Something went wrong on our side. Your sessions and payouts aren’t affected.</Blank></div>;
  const zone = viewer.zone, now = new Date(), { todo, coming, troubles, listings } = day, broken = day.payoutStatus !== 'verified', profile = `/coaches/${viewer.username}`;
  return (
    <div className={s.page}>
      <div className={s.head}><p className={s.lead}>{day.nextFree ? <>Gamers can find and book you. Your next free time is <b>{formatWhen(day.nextFree, zone, now)}</b>.</> : <>Gamers can find you, but you have no free times in the next {BOOKING_WEEKS} weeks. <TextLink href="/coach/profile?part=hours">Change your hours</TextLink></>}</p><ButtonLink small look="secondary" href="/coach/profile">Edit profile</ButtonLink></div>
      <div className={d.columns}>
        <div className={d.column}>
          {day.brandNew && !broken && !todo.length
            ? <Card lit as="section"><div className={s.welcome}><h2>You’re live on Harbourly</h2><p>Gamers can find your profile and book you. We’ll email you as soon as someone does.</p><div className={d.buttons}><ButtonLink href={profile}>View your profile</ButtonLink></div></div></Card>
            : <Group title="To do">{todo.length || broken
              ? <Card lit flush><ul>{broken && <li className={d.item}><Payouts day={day} /></li>}{todo.map((t, i) => <li key={t.kind + t.b.id} className={d.item}><Item t={t} first={!i && !broken} zone={zone} now={now} /></li>)}</ul></Card>
              : <Card lit><p className={d.quiet}><b>Nothing needs you right now</b>Sessions to join, new times to answer and reports to respond to show here when they’re waiting on you.</p></Card>}</Group>}
          <Group title="Coming up"><ComingUp rows={coming} zone={zone} now={now} /></Group>
          {troubles.length > 0 && <Group title="Reports"><Card flush><ul>{troubles.map((t) => <li key={t.id} className={d.item}><Report t={t} zone={zone} now={now} /></li>)}</ul></Card></Group>}
        </div>
        <div className={d.column}>
          <Group title="Earnings"><Earnings day={day} broken={broken} /></Group>
          <Group title="Your games"><Card flush><ul>{listings.map((l) => <li key={l.id} className={s.game}><Game l={l} day={day} /></li>)}</ul><p className={d.foot}><TextLink href="/coach/profile?part=prices">Manage games and prices</TextLink></p></Card></Group>
          <Group title="Reviews">{day.reviews.length ? <Card flush><p className={s.rating}><Rating value={day.coach?.rating ?? null} count={day.coach?.reviews ?? 0} /></p><ul>{day.reviews.map((r) => <li key={r.id} className={s.review}><p><b>{r.username}</b><Stars value={r.stars} /></p>{r.body && <p className={s.words}>{r.body}</p>}<small>{r.game}, {formatMonth(r.at, zone)}</small></li>)}</ul><p className={d.foot}><TextLink href={`${profile}#reviews`}>All reviews</TextLink></p></Card>
            : <Card><p className={d.quiet}><b>No reviews yet</b>Gamers can leave one once they’ve confirmed a session.</p></Card>}</Group>
          {day.progress !== null && <Group title="New coach label"><Card><div className={s.label}>
            <p id="new-coach"><b>{day.progress} of {NEW_COACH_SESSIONS} sessions done</b></p>
            <progress max={NEW_COACH_SESSIONS} value={day.progress} aria-labelledby="new-coach" />
            <p>Gamers see “New coach” beside your name until you’ve been paid in full for {NEW_COACH_SESSIONS} sessions. The count starts again from 0 if you cancel less than {inWords(LIMITS.rescheduleUntil)} before a session, or one is refunded after a report.</p>
          </div></Card></Group>}
        </div>
      </div>
    </div>
  );
}
const Group = ({ title, children }: { title: string; children: ReactNode }) => <section className={d.group} aria-label={title}><h2>{title}</h2>{children}</section>;

function Payouts({ day }: { day: CoachDay }) {
  const them = PROVIDER_NAMES[day.payoutProvider];
  return <><div className={d.head}><h3>Your payouts are on hold</h3></div><p>{them} {day.payoutStatus === 'failed' ? 'couldn’t confirm your ID or bank account any more' : 'needs to check your account again'}. Gamers can still book you, and what you earn is sent once this is sorted out.</p><div className={d.buttons}><ButtonLink href="/coach/payout">See what to do</ButtonLink></div></>;
}

function Item({ t, first, zone, now }: { t: CoachTodo; first: boolean; zone: string; now: Date }) {
  const { b } = t, view = sessionPath('coach', b.id), look = first ? 'primary' : 'secondary';
  switch (t.kind) {
    case 'join': return (
      <>
        <Head title={now < b.startsAt ? `Your session with ${b.name} is about to start` : `Your session with ${b.name} is on`} status={b.status} level={3} />
        <Who b={b} zone={zone} />
        <div className={d.buttons}><ButtonLink look={look} href={`/sessions/${b.id}/live`}>Join session</ButtonLink><ButtonLink look="secondary" href={view}>View session</ButtonLink><span>Until {formatClock(endOf(b.startsAt), zone)} {zoneName(zone)}</span></div>
      </>
    );
    case 'respond': return (
      <>
        <Head title={`${b.name} reported a problem`} status={b.status} level={3} />
        <p>{t.reason}. You can send one response before the team decides. Your payment stays held until then.</p>
        <Who b={b} zone={zone} />
        <p>Respond by <b>{formatTime(t.by, zone)}</b>, <TimeLeft left={t.by.getTime() - now.getTime()} /> from now. After that, {t.noShow ? `${b.name} is refunded in full automatically and you aren’t paid.` : 'the team decides without it.'}</p>
        <div className={d.buttons}><ButtonLink look={look} href={`${view}/respond`}>Read and respond</ButtonLink><ButtonLink look="secondary" href={view}>View session</ButtonLink></div>
      </>
    );
    case 'move': return (
      <>
        <Head title={`${b.name} asked to move this session`} status={b.status} note="Reschedule requested" level={3} />
        <p>Pick one of the new times, or decline and keep {formatTime(b.startsAt, zone)}.</p>
        <Who b={b} zone={zone} />
        <ul className={d.offers} aria-label="New times">{b.offered!.map((x) => <li key={+x}>{formatSession(x, zone)}</li>)}</ul>
        <p>Reply by <b>{formatTime(t.by, zone)}</b>, <TimeLeft left={t.by.getTime() - now.getTime()} /> from now. If you don’t, the current time stays.</p>
        <div className={d.buttons}><ButtonLink look={look} href={view}>Choose or decline</ButtonLink></div>
      </>
    );
  }
}

function ComingUp({ rows: [next, ...rest], zone, now }: { rows: Row[]; zone: string; now: Date }) {
  if (!next) return <Card><p className={d.quiet}><b>No sessions coming up</b>When a gamer books and pays for one of your times, it shows here.</p></Card>;
  const opens = joinOpensAt(next.startsAt);
  return (
    <Card flush>
      <div className={d.item}>
        <Head title={`Session with ${next.name}`} status={next.status} note={next.moving ? 'Reschedule requested' : undefined} level={3} />
        <Who b={next} zone={zone} />
        <p>Join opens {inWords(LIMITS.joinOpens)} before the start, at {formatClock(opens, zone)} {zoneName(zone)}. That’s in <TimeLeft left={opens.getTime() - now.getTime()} />.</p>
        <div className={d.buttons}><ButtonLink look="secondary" href={sessionPath('coach', next.id)}>View session</ButtonLink></div>
      </div>
      {rest.length > 0 && <div className={d.rest}><Rows rows={rest.slice(0, 4)} role="coach" zone={zone} /></div>}
      <p className={d.foot}><span>{rest.length > 4 && `${rest.length - 4} more coming up`}</span><TextLink href="/coach/sessions">All coach sessions</TextLink></p>
    </Card>
  );
}

const OUTCOME: Record<string, string> = { refunded: 'Settled: the gamer was refunded in full.', paid: 'Settled: you’re paid in full.', split: 'Settled: you’re paid half.', answered: 'The team has answered.' };
function Report({ t, zone, now }: { t: Trouble; zone: string; now: Date }) {
  const mine = t.by === 'coach', waiting = mine && t.about === 'session' && t.status !== 'resolved' && !t.responded && t.respondBy && t.respondBy > now ? t.respondBy : null;
  return (
    <>
      <Head title={mine ? `You reported: ${t.reason}` : `${t.b.name} reported: ${t.reason}`} status={t.b.status} level={3} />
      <Who b={t.b} zone={zone} />
      <p>{t.status === 'resolved' ? OUTCOME[t.outcome ?? 'answered'] : waiting ? <>{t.b.name} can respond until <b>{formatTime(waiting, zone)}</b>. Then the team decides.</> : 'The Harbourly team is looking into it, and will email you the outcome.'}{t.status !== 'resolved' && t.about === 'session' && ' Your payment stays held until then.'}</p>
      <div className={d.buttons}><ButtonLink look="secondary" href={sessionPath('coach', t.b.id)}>View session</ButtonLink></div>
    </>
  );
}

function Earnings({ day, broken }: { day: CoachDay; broken: boolean }) {
  const money = (n: number) => formatExact(n, day.currency);
  return (
    <Card flush>
      <dl className={s.money}>
        <div><dt>Released to you</dt><dd>{money(day.released)}</dd></div>
        <div><dt>Held</dt><dd>{money(day.held)}</dd></div>
      </dl>
      <p className={s.note}>{day.heldFor ? `Held is for ${day.heldFor === 1 ? '1 session' : `${day.heldFor} sessions`} that gamers have paid for. ` : ''}Each payment is released when the gamer confirms the session, or {inWords(LIMITS.autoRelease)} after it. Both amounts are after Harbourly’s commission.</p>
      <p className={d.foot}><TextLink href="/coach/payout">{broken ? 'Sort out your payouts' : 'Payout account'}</TextLink></p>
    </Card>
  );
}

function Game({ l, day }: { l: Listing; day: CoachDay }) {
  const state = { under_review: 'Under review', declined: 'Not approved', draft: 'Not sent to the team yet', approved: l.pending ? 'New rank under review' : null }[l.status];
  return (
    <>
      <div><h3>{l.name}</h3><p>{l.rank || 'No rank yet'}</p>{state && <p className={l.status === 'declined' ? s.late : undefined}>{state}</p>}</div>
      <p className={s.price}>{l.status === 'approved' && (l.price ? formatExact(l.price, day.currency) : 'No price, so not listed')}</p>
    </>
  );
}
