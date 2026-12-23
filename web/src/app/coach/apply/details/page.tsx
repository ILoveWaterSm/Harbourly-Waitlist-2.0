import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Notice } from '@/components/Notice';
import { Shell } from '@/components/Shell';
import { hasChanged, problemsIn, REJECTIONS, TO_CHANGE } from '@/lib/application';
import { getApplication, type Application } from '@/lib/apply';
import { getReference } from '@/lib/coaches';
import { formatTime } from '@/lib/time';
import { requireViewer } from '@/lib/viewer';
import { Act } from '../../../sessions/forms';
import s from '../../coach.module.css';
import { Sent } from '../../Sent';
import { submit } from '../actions';
import { ApplicationForm } from './ApplicationForm';

export const metadata: Metadata = { title: 'Your coach application' };
/** Step 2: games, ranks and proof. After a rejection: the same, with the reason on top. */
export default async function Details({ searchParams }: PageProps<'/coach/apply/details'>) {
  const viewer = await requireViewer('/coach/apply/details'), [a, { games }] = await Promise.all([getApplication(viewer.id), getReference(viewer.id)]);
  if (!a) redirect('/coach/apply');
  if (a.status !== 'draft' && a.status !== 'rejected') redirect('/coach/dashboard');
  const ready = !a.wait && !Object.keys(problemsIn(a)).length && hasChanged(a, a.sent, a.flagged);
  if ((await searchParams).step === 'check' && ready) return (
    <Shell viewer={viewer} focus narrow>
      <p className={s.back}><TextLink quiet href="/coach/apply/details">Back to your answers</TextLink></p>
      <h1>Send your application?</h1>
      <p className={s.lead}>You can’t change it while the team is checking it. We’ll email you the answer.</p>
      <div className={s.form}>
        <Card lit as="section"><h2 className="sr">Your answers</h2><Sent a={a} /></Card>
        <div className={s.buttons}><Act action={submit} label="Submit application" busyLabel="Submitting…" /><ButtonLink look="secondary" href="/coach/apply/details">Keep editing</ButtonLink></div>
      </div>
    </Shell>
  );
  return (
    <Shell viewer={viewer} focus narrow>
      <p className={s.back}><TextLink quiet href="/coach/dashboard">Back to Coach dashboard</TextLink></p>
      <h1>{a.status === 'rejected' ? 'Change your application' : 'Your coach application'}</h1>
      <p className={s.lead}>{a.status === 'rejected' ? 'Everything you entered is still here.' : 'Your answers save as you go, so you can leave and come back.'}</p>
      {a.status === 'rejected' && <div className={s.gap}><Returned a={a} zone={viewer.zone} /></div>}
      <ApplicationForm key={a.submittedAt?.getTime() ?? 0} first={{ games: a.games, link: a.link, story: a.story }} all={games} flagged={a.flagged} sent={a.sent} wait={a.wait && formatTime(a.wait, viewer.zone)} />
    </Shell>
  );
}

/** Why it came back, what the team wrote, and when it can go again. */
function Returned({ a, zone }: { a: Application; zone: string }) {
  return (
    <Notice warn title={a.reason ? REJECTIONS[a.reason] : 'The team sent this back.'}>
      {a.note && <p>From the team: “{a.note}”</p>}
      <p>{a.wait ? <>This was your third try or later, so there’s a wait. You can send it again from <b>{formatTime(a.wait, zone)}</b>. You can change it before then.</> : `${TO_CHANGE[a.flagged ?? 'any']}, then send it again.`}</p>
    </Notice>
  );
}
