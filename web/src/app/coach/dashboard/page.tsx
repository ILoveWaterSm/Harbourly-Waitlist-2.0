import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Suspense, type ReactNode } from 'react';
import { PhoneCheck } from '@/app/coaches/[username]/book/PhoneCheck';
import { ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Icon } from '@/components/Icon';
import { Blank, Skeleton } from '@/components/Notice';
import { Retry } from '@/components/Retry';
import { Shell } from '@/components/Shell';
import { REJECTIONS } from '@/lib/application';
import { getApplication, type Application } from '@/lib/apply';
import { readAs } from '@/lib/db';
import { getPayout } from '@/lib/payouts';
import { getSetup, missing } from '@/lib/profile';
import { STEP_NAMES } from '@/lib/profile-rules';
import { PROVIDER_NAMES } from '@/lib/services/payments';
import { SUPPORT_EMAIL } from '@/lib/terms';
import { formatTime, LIMITS } from '@/lib/time';
import { rehearse, requireViewer, type Viewer } from '@/lib/viewer';
import s from '../coach.module.css';
import { Sent } from '../Sent';
import { Live } from './Live';

export const metadata: Metadata = { title: 'Coach dashboard' };
/** Where a coach stands, and the next thing to do. Nothing about booking as a gamer shows here. */
export default async function CoachDashboard() {
  const viewer = await requireViewer('/coach/dashboard');
  if (!viewer.coach) redirect('/coach/apply');
  return <Shell viewer={viewer}><h1>Coach dashboard</h1><Suspense fallback={<div className={s.state}><Loading /></div>}><Body viewer={viewer} /></Suspense></Shell>;
}

async function load(viewer: Viewer) { await rehearse(); return (await getApplication(viewer.id))!; }
async function Body({ viewer }: { viewer: Viewer }) {
  const a = await load(viewer).catch((e: unknown) => { console.error(e); return null; });
  return a?.status === 'live' ? <Live viewer={viewer} /> : <div className={s.state}><Before a={a} viewer={viewer} /></div>;
}
/** Every state before going live, and after it has ended. */
function Before({ a, viewer }: { a: Application | null; viewer: Viewer }) {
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
      <p>{a.wait ? <>You can send it again from <b>{formatTime(a.wait, zone)}</b>. You can change it before then.</> : 'You can change it and send it again now. Everything you entered is still there.'}</p></Now>;
    case 'not_eligible': return <Now title="You can’t coach on Harbourly"><p>The team has closed your application, and you can’t apply again. You can still book sessions as a gamer.</p><p>If you think this is a mistake, write to {SUPPORT_EMAIL}.</p></Now>;
    case 'suspended': case 'banned': return <Now title={a.status === 'banned' ? 'You can’t coach on Harbourly any more' : 'Your coach profile is suspended'}><p>We’ve emailed you the reason. Gamers can’t see your profile or book you.{a.status === 'suspended' && <> Sessions that are already booked still go ahead, unless we’ve emailed you that they’re cancelled: see <TextLink href="/coach/sessions">Coach sessions</TextLink>.</>}</p><p>If you think it’s a mistake, write to {SUPPORT_EMAIL}.</p></Now>;
    case 'approved': return <ToDo who={viewer.id} />;
    case 'live': return null;
  }
}
/** What's left before going live. The first thing they can do has the green button; what waits on someone else has none. */
async function ToDo({ who }: { who: string }) {
  const [p, profile, [me]] = await Promise.all([getPayout(who), getSetup(who), readAs(who, (tx) => tx<{ phone: string; proven: boolean }[]>`select right(phone, 4) as phone, phone_verified_at is not null as proven from accounts where id = ${who}`)]);
  const them = PROVIDER_NAMES[p!.provider], failed = p!.status === 'failed', paid = p!.status === 'verified', left = missing(profile!), begun = !!profile!.name;
  const payout = { title: failed ? 'Your payout account couldn’t be verified' : 'Set up payouts', done: paid, act: failed, words: paid ? `Your account with ${them} is ready.` : failed ? `${them} couldn’t confirm your ID or bank account.` : p!.submitted ? `${them} is checking your details. That can take a few days.` : p!.status === 'in_progress' ? `${them} still needs something from you.` : `${them} checks your ID and your bank account, so you can be paid.`,
    href: '/coach/payout', waits: p!.submitted && !paid, label: paid || p!.submitted && !failed ? null : failed ? 'See what to do' : p!.status === 'in_progress' ? 'Continue' : 'Set up payouts' };
  const about = { title: 'Finish your profile', done: profile!.done, act: false, waits: false, words: profile!.done ? 'You can still change it before you go live.' : begun ? `Still to do: ${list(left.length ? left.map((x) => STEP_NAMES[x].toLowerCase()) : ['a last look'])}.` : 'Who you are, your hours and your prices. A photo and a showcase are optional.', href: '/coach/setup', label: profile!.done ? null : begun ? 'Continue' : 'Start your profile' };
  const rows = [payout, about], first = me!.proven ? rows.find((r) => r.label) : undefined, open = rows.filter((r) => !r.done).length + +!me!.proven;
  return <>
    <div><h2 className={s.title}>You’re approved</h2><p className={s.lead}>{open ? `${open === 1 ? 'One thing' : open === 2 ? 'Two things' : 'Three things'} left before gamers can book you. Once everything is done, you go live automatically.` : 'Everything is done. You go live in a moment.'}</p></div>
    <Card flush lit as="section"><ul>
      <Row title="Application" words="The team has checked your ranks." done />
      <li className={s.todo}><Mark done={me!.proven} /><div><h3>Verify your phone</h3>{me!.proven && <p>Your number ending {me!.phone} is verified.</p>}</div>
        {!me!.proven && <div className={s.wide}><PhoneCheck plain last={me!.phone} wait={LIMITS.codeResend} why="Coaches need a verified phone." /></div>}</li>
      {rows.map((r) => <Row key={r.href} {...r} act={r.act}>{r.label ? <ButtonLink small look={r === first ? 'primary' : 'secondary'} href={r.href}>{r.label}</ButtonLink> : (r.done || r.waits) && <TextLink quiet href={r.href}>{r === about ? 'Change' : 'View'}</TextLink>}</Row>)}
    </ul></Card>
  </>;
}
const Mark = ({ done, act }: { done?: boolean; act?: boolean }) => <><Icon name={done ? 'check' : act ? 'alert-circle' : 'clock'} size={22} className={done ? s.done : act ? s.act : undefined} /><span className="sr">{done ? 'Done:' : 'To do:'}</span></>;
function Row({ title, words, done, act, children }: { title: string; words: string; done?: boolean; act?: boolean; children?: ReactNode }) {
  return <li className={s.todo}><Mark done={done} act={act} /><div><h3>{title}</h3><p>{words}</p></div>{children}</li>;
}
const list = (names: string[]) => new Intl.ListFormat('en-GB').format(names);

function Now({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <Card lit as="section"><div className={s.now}><h2 className={s.title}>{title}</h2><div className={s.text}>{children}</div>{action}</div></Card>;
}
const Answers = ({ a }: { a: Application }) => <Card as="section"><h2 className="sr">What you sent</h2><Sent a={a} /></Card>;

function Loading() {
  return <div role="status" aria-label="Loading your dashboard"><Card lit><div className={s.now}><Skeleton w="45%" h={20} /><Skeleton /><Skeleton w="70%" /><Skeleton w={190} h={44} /></div></Card></div>;
}
