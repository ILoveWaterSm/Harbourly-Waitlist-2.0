import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { ButtonLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Blank } from '@/components/Notice';
import { Shell } from '@/components/Shell';
import { canCoachFrom, getApplication } from '@/lib/apply';
import { COMMISSION, percent } from '@/lib/money';
import { inCountry } from '@/lib/people';
import { inWords, LIMITS } from '@/lib/time';
import { requireViewer } from '@/lib/viewer';
import { Act } from '../../sessions/forms';
import s from '../coach.module.css';
import { start } from './actions';

export const metadata: Metadata = { title: 'Become a coach' };
/** Step 1: what coaching here involves, and what they'll need. */
export default async function Apply() {
  const viewer = await requireViewer('/coach/apply'), [application, home] = await Promise.all([getApplication(viewer.id), canCoachFrom(viewer.id)]);
  if (application && application.status !== 'draft') redirect(application.status === 'rejected' ? '/coach/apply/details' : '/coach/dashboard');
  if (!home.open) return (
    <Shell viewer={viewer}>
      <h1>Become a coach</h1>
      <Blank mascot title={`Coaching isn’t available in ${inCountry(home.country)} yet.`} action={<ButtonLink href="/coaches">Browse coaches</ButtonLink>}>You can still book sessions as a gamer.</Blank>
    </Shell>
  );
  return (
    <Shell viewer={viewer}>
      <h1>Become a coach</h1>
      <p className={s.lead}>Coach one gamer at a time, in one-hour sessions over voice and screen share. You choose your games, your prices and your hours.</p>
      <div className={s.two}>
        <Card lit as="section">
          <h2 className={s.title}>How it works</h2>
          <ol className={s.steps}>
            <li><b>Apply.</b> Tell us your games and ranks, with screenshots that prove them. The team checks every application by hand.</li>
            <li><b>Get set up.</b> Once you’re approved, set up payouts, then write your profile and choose your prices and hours.</li>
            <li><b>Go live.</b> Gamers book and pay through Harbourly. You meet them in the call on this site.</li>
            <li><b>Get paid.</b> You’re paid after each session, once the gamer confirms it or {inWords(LIMITS.autoRelease)} have passed. Harbourly keeps {percent(COMMISSION)} of your price.</li>
          </ol>
        </Card>
        <Card as="section">
          <h2 className={s.title}>What you’ll need</h2>
          <ul className={s.needs}>
            <li><b>Proof of your rank</b>Screenshots from the game, for each game you want to coach.</li>
            <li><b>A government ID</b>Checked by our payment partner when you set up payouts, not now.</li>
            <li><b>A bank account in {inCountry(home.country)}</b>In your own name. This is where you’re paid.</li>
          </ul>
        </Card>
      </div>
      <div className={s.after}>{application ? <ButtonLink href="/coach/apply/details">Continue your application</ButtonLink> : <Act action={start} label="Start your application" busyLabel="Starting…" />}</div>
    </Shell>
  );
}
