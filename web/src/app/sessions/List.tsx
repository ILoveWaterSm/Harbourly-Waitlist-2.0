import Link from 'next/link';
import { Suspense } from 'react';
import { ButtonLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { LoadMore } from '@/components/LoadMore';
import { Blank, Skeleton } from '@/components/Notice';
import { Avatar } from '@/components/Person';
import { Retry } from '@/components/Retry';
import { Shell } from '@/components/Shell';
import { Status } from '@/components/Status';
import { imageUrl } from '@/lib/images';
import { listSessions, PAST_PAGE, sessionPath, tidyHold, type Role, type Row } from '@/lib/sessions';
import { formatTime } from '@/lib/time';
import { rehearse, type Viewer } from '@/lib/viewer';
import s from './sessions.module.css';

/** My sessions and Coach sessions: the same page for each role. */
export function SessionsPage({ viewer, role, show }: { viewer: Viewer; role: Role; show: unknown }) {
  const n = Math.ceil(Number(show) / PAST_PAGE) * PAST_PAGE;
  return (
    <Shell viewer={viewer}>
      <h1>{role === 'coach' ? 'Coach sessions' : 'My sessions'}</h1>
      <Suspense fallback={<Loading />}><Lists viewer={viewer} role={role} show={Number.isFinite(n) && n > PAST_PAGE ? Math.min(n, 2000) : PAST_PAGE} /></Suspense>
    </Shell>
  );
}

async function load(viewer: Viewer, role: Role, show: number) {
  await rehearse();
  if (role === 'gamer') await tidyHold(viewer.id);
  return listSessions(viewer.id, role, show);
}
async function Lists({ viewer, role, show }: { viewer: Viewer; role: Role; show: number }) {
  const data = await load(viewer, role, show).catch((e: unknown) => { console.error(e); return null; });
  if (!data) return <div role="alert"><Blank mascot title="We couldn’t load your sessions" action={<Retry />}>Something went wrong on our side. Your bookings and payments aren’t affected.</Blank></div>;
  const { ahead, past, total } = data;
  if (!ahead.length && !total) return role === 'coach'
    ? <Blank mascot title="No sessions yet">When a gamer books and pays for one of your times, it shows here.</Blank>
    : <Blank mascot title="No sessions yet" action={<ButtonLink href="/coaches">Browse coaches</ButtonLink>}>Sessions you book show here, with their status.</Blank>;
  return (
    <>
      <section className={s.group}>
        <h2 className={s.title}>Upcoming</h2>
        {ahead.length ? <Card lit flush><Rows rows={ahead} role={role} zone={viewer.zone} /></Card> : <p className={s.text}>No sessions coming up.</p>}
      </section>
      {total > 0 && <section className={s.group}>
        <h2 className={s.title}>Past</h2>
        <div id="past"><Card flush><Rows rows={past} role={role} zone={viewer.zone} /></Card></div>
        {total > PAST_PAGE && <div className={s.more}><LoadMore list="past" href={`${role === 'coach' ? '/coach' : ''}/sessions?show=${show + PAST_PAGE}`} shown={past.length} total={total} label="Load more" busyLabel="Loading more" /></div>}
      </section>}
    </>
  );
}

/** One session per row. The whole row opens it. `tight` is for a narrow column. */
export function Rows({ rows, role, zone, tight }: { rows: Row[]; role: Role; zone: string; tight?: boolean }) {
  return (
    <ul>{rows.map((r) => (
      <li key={r.id} className={tight ? `${s.row} ${s.tight}` : s.row}>
        <Avatar name={r.name} src={imageUrl(r.avatar)} size={40} />
        <p className={s.who}><Link data-entry href={sessionPath(role, r.id)}>{r.name}</Link><small>{r.game}</small></p>
        <p className={s.when}>{formatTime(r.startsAt, zone)}</p>
        <div className={s.how}><Status status={r.status} note={r.moving ? 'Reschedule requested' : undefined} /></div>
      </li>
    ))}</ul>
  );
}

function Loading() {
  return (
    <div className={s.group} role="status" aria-label="Loading sessions">
      <Card lit flush>{[1, 2, 3, 4, 5].map((n) => (
        <div key={n} className={s.row}><Skeleton w={40} h={40} round /><div className={s.who}><Skeleton w="50%" h={16} /></div><div className={s.when}><Skeleton w={140} /></div><div className={s.how}><Skeleton w={90} /></div></div>
      ))}</Card>
    </div>
  );
}
