import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Blank, Skeleton } from '@/components/Notice';
import { Avatar } from '@/components/Person';
import { Retry } from '@/components/Retry';
import { Shell } from '@/components/Shell';
import { TimeLeft } from '@/components/TimeLeft';
import { imageUrl } from '@/lib/images';
import type { Problem } from '@/lib/dashboard';
import { sessionPath, type Row } from '@/lib/sessions';
import { formatClock, formatTime, formatToday, greeting, inWords, joinOpensAt, LIMITS, zoneName } from '@/lib/time';
import { requireViewer, type Viewer } from '@/lib/viewer';
import { Rows } from '../sessions/List';
import { load } from './load';
import { Head, TodoBox, Who } from './Todo';
import s from './dashboard.module.css';

export const metadata: Metadata = { title: 'Dashboard' };
/** The gamer dashboard: what needs them, and what's coming. Nothing about coaching shows here. */
export default async function DashboardPage() {
  const viewer = await requireViewer('/dashboard'), now = new Date();
  return (
    <Shell viewer={viewer}>
      <div className={s.page}>
        <div className={s.banner}>
          <Avatar name={viewer.username} src={imageUrl(viewer.avatar)} size={56} />
          <div><h1>{greeting(now, viewer.zone)}, {viewer.username}</h1><p>{formatToday(now, viewer.zone)}</p></div>
          <ButtonLink look="secondary" href="/coaches">Browse coaches</ButtonLink>
        </div>
        <Suspense fallback={<Loading />}><Body viewer={viewer} /></Suspense>
      </div>
    </Shell>
  );
}

async function Body({ viewer }: { viewer: Viewer }) {
  const loaded = await load(viewer).catch((e: unknown) => { console.error(e); return null; });
  if (!loaded) return <div role="alert"><Blank mascot title="We couldn’t load your dashboard" action={<Retry />}>Something went wrong on our side. Your bookings and payments aren’t affected.</Blank></div>;
  const [{ todo, coming, problems, recent, brandNew }, { currencies }] = loaded, zone = viewer.zone, now = new Date();
  if (brandNew) return (
    <div className={s.first}><Blank mascot title="Book your first session" action={<ButtonLink href="/coaches">Browse coaches</ButtonLink>}>
      Find a coach for your game and pick a one-hour time. Harbourly holds your payment until you confirm the session went ahead. Your sessions, and anything that needs you, show here.
    </Blank></div>
  );
  return (
    <div className={s.columns}>
      <section className={s.column} aria-label="To do"><div className={s.group}><h2>To do</h2><TodoBox items={todo} most={3} level={3} zone={zone} now={now} currencies={currencies} /></div></section>
      <div className={s.column}>
        <section className={s.group}><h2>Coming up</h2><ComingUp rows={coming} zone={zone} now={now} /></section>
        {problems.length > 0 && <section className={s.group}><h2>Problems you’ve reported</h2><Card flush><ul>{problems.map((p) => <li key={p.id} className={s.item}><Reported p={p} zone={zone} now={now} /></li>)}</ul></Card></section>}
        {recent.length > 0 && <section className={s.group}><h2>Recent sessions</h2><Card flush><Rows tight rows={recent} role="gamer" zone={zone} /><p className={s.foot}><TextLink href="/sessions">All sessions</TextLink></p></Card></section>}
      </div>
    </div>
  );
}

function ComingUp({ rows: [next, ...rest], zone, now }: { rows: Row[]; zone: string; now: Date }) {
  if (!next) return <Card><p className={s.quiet}><b>No sessions coming up</b>Sessions you book show here, with the time to join.</p></Card>;
  const opens = joinOpensAt(next.startsAt);
  return (
    <Card flush>
      <div className={s.item}>
        <Head title={`Session with ${next.name}`} status={next.status} note={next.moving ? 'Reschedule requested' : undefined} level={3} />
        <Who b={next} zone={zone} />
        <p>Join opens {inWords(LIMITS.joinOpens)} before the start, at {formatClock(opens, zone)} {zoneName(zone)}. That’s in <TimeLeft left={opens.getTime() - now.getTime()} />.</p>
        <div className={s.buttons}><ButtonLink look="secondary" href={sessionPath('gamer', next.id)}>View session</ButtonLink></div>
      </div>
      {rest.length > 0 && <div className={s.rest}><Rows tight rows={rest.slice(0, 3)} role="gamer" zone={zone} /></div>}
      {rest.length > 3 && <p className={s.foot}><span>{rest.length - 3} more coming up</span><TextLink href="/sessions">All sessions</TextLink></p>}
    </Card>
  );
}

const STAGE = { open: 'We’ve got your report.', under_review: 'The Harbourly team is looking into it.', resolved: 'The team has settled this.' };
function Reported({ p, zone, now }: { p: Problem; zone: string; now: Date }) {
  const waiting = p.status !== 'resolved' && !p.responded && p.respondBy && p.respondBy > now ? p.respondBy : null;
  return (
    <>
      <Head title={p.reason} status={p.b.status} level={3} />
      <Who b={p.b} zone={zone} />
      <p>{STAGE[p.status]} Sent {formatTime(p.sentAt, zone)}.</p>
      {waiting && <p>No response from {p.b.name} yet. They can answer until <b>{formatTime(waiting, zone)}</b>, <TimeLeft left={waiting.getTime() - now.getTime()} /> from now. After that, {p.noShow ? 'you’re refunded in full automatically.' : 'the team decides without it.'}</p>}
      <div className={s.buttons}><ButtonLink look="secondary" href={sessionPath('gamer', p.b.id)}>View session</ButtonLink></div>
    </>
  );
}

function Loading() {
  const block = <div className={s.item}><Skeleton w="55%" h={20} /><Skeleton /><Skeleton w="70%" /><Skeleton w={150} h={44} /></div>;
  return (
    <div className={s.columns} role="status" aria-label="Loading your dashboard">
      <div className={s.column}><div className={s.group}><Skeleton w={70} h={20} /><Card lit flush>{block}{block}</Card></div></div>
      <div className={s.column}><div className={s.group}><Skeleton w={110} h={20} /><Card flush>{block}</Card></div></div>
    </div>
  );
}
