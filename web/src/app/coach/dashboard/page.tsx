import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { ButtonLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Blank, Skeleton } from '@/components/Notice';
import { Retry } from '@/components/Retry';
import { Shell } from '@/components/Shell';
import { REJECTIONS } from '@/lib/application';
import { getApplication, type Application } from '@/lib/apply';
import { SUPPORT_EMAIL } from '@/lib/terms';
import { formatDay, formatTime } from '@/lib/time';
import { rehearse, requireViewer, type Viewer } from '@/lib/viewer';
import s from '../coach.module.css';
import { Sent } from '../Sent';

export const metadata: Metadata = { title: 'Coach dashboard' };
/** Where a coach stands, and the next thing to do. Nothing about booking as a gamer shows here. */
export default async function CoachDashboard() {
  const viewer = await requireViewer('/coach/dashboard');
  if (!viewer.coach) redirect('/coach/apply');
  return <Shell viewer={viewer}><h1>Coach dashboard</h1><div className={s.state}><Suspense fallback={<Loading />}><Body viewer={viewer} /></Suspense></div></Shell>;
}

async function load(viewer: Viewer) { await rehearse(); return (await getApplication(viewer.id))!; }
async function Body({ viewer }: { viewer: Viewer }) {
  const a = await load(viewer).catch((e: unknown) => { console.error(e); return null; });
  if (!a) return <div role="alert"><Blank mascot title="We couldn’t load your dashboard" action={<Retry />}>Something went wrong on our side. Nothing you entered is lost.</Blank></div>;
  const zone = viewer.zone;
  switch (a.status) {
    case 'draft': return <Now title="Finish your application" action={<ButtonLink href="/coach/apply/details">Continue your application</ButtonLink>}>
      <p>{a.games.length ? `You’ve started with ${list(a.games.map((g) => g.name))}. Your draft is saved.` : 'Add your games, your ranks and screenshots that prove them. The team checks every application by hand.'}</p></Now>;
    case 'submitted': return <>
      <Now title="Your application is under review"><p>You sent it on <b>{formatTime(a.submittedAt!, zone)}</b>. The team is checking your ranks against your screenshots. We’ll email you the answer, and there’s nothing you need to do until then.</p></Now>
      <Answers a={a} /></>;
    case 'rejected': return <Now title="Your application needs a change" action={<ButtonLink href="/coach/apply/details">Change your application</ButtonLink>}>
      <p>{a.reason && REJECTIONS[a.reason]}</p>{a.note && <p>From the team: “{a.note}”</p>}
      <p>{a.wait ? <>You can send it again from <b>{formatDay(a.wait, zone)}</b>. You can change it before then.</> : 'You can change it and send it again now. Everything you entered is still there.'}</p></Now>;
    case 'not_eligible': return <Now title="You can’t coach on Harbourly"><p>The team has closed your application, and you can’t apply again. You can still book sessions as a gamer.</p><p>If you think this is a mistake, write to {SUPPORT_EMAIL}.</p></Now>;
    case 'suspended': case 'banned': return <Now title={a.status === 'banned' ? 'You can’t coach on Harbourly any more' : 'Your coach profile is suspended'}><p>Gamers can’t see your profile or book you. To talk about it, write to {SUPPORT_EMAIL}.</p></Now>;
    default: return <Now title="You’re approved"><p>We’ll show what’s left to do here.</p></Now>;
  }
}
const list = (names: string[]) => new Intl.ListFormat('en-GB').format(names);

function Now({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <Card lit as="section"><div className={s.now}><h2 className={s.title}>{title}</h2><div className={s.text}>{children}</div>{action}</div></Card>;
}
const Answers = ({ a }: { a: Application }) => <Card as="section"><h2 className="sr">What you sent</h2><Sent a={a} /></Card>;

function Loading() {
  return <div role="status" aria-label="Loading your dashboard"><Card lit><div className={s.now}><Skeleton w="45%" h={20} /><Skeleton /><Skeleton w="70%" /><Skeleton w={190} h={44} /></div></Card></div>;
}
