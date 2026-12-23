import { ButtonLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Stars } from '@/components/Rating';
import { TimeLeft } from '@/components/TimeLeft';
import { getReview, LONGEST_REVIEW, reviewUntil, type OwnReview } from '@/lib/after';
import { formatExact, payout } from '@/lib/money';
import { DAY, formatDay, formatTime, inWords, LIMITS } from '@/lib/time';
import { bookHref } from '../coaches/[username]/book/href';
import { confirm, review } from './actions';
import { Act, ReviewForm } from './forms';
import { Panel, type Seen } from './Panel';
import { Problem } from './Problem';
import s from './sessions.module.css';

/** The hour is over, and the gamer says whether it went ahead. `step` is 'confirm' once they've chosen to, so one tap never pays by accident. */
export function Pending({ b, viewer, role, now, currency, path, step }: Seen & { step: unknown }) {
  const zone = viewer.zone, left = b.releaseAt!.getTime() - now.getTime(), at = <b>{formatTime(b.releaseAt!, zone)}</b>;
  if (role === 'coach') return (
    <Panel title={`Waiting for ${b.name} to confirm`}>
      <p>You’re paid {formatExact(payout(b.price, b.rate).payout, currency)} when {b.name} confirms the session went ahead.</p>
      <p>If {b.name} does nothing, you’re paid automatically on {at}. If something went wrong, report it before the payment is released.</p>
      <div className={s.buttons}><ButtonLink look="secondary" href={`${path}/report`}>Report a problem</ButtonLink></div>
    </Panel>
  );
  if (step === 'confirm') return (
    <Panel title={`Confirm your session with ${b.name} went ahead?`}>
      <p>This releases your payment to {b.name}. After this you can only report payment problems, for up to {inWords(LIMITS.paymentProblem)}.</p>
      <div className={s.buttons}>
        <ButtonLink look="secondary" scroll={false} href={path}>Not yet</ButtonLink>
        <Act action={confirm.bind(null, b.id)} label="Confirm session" busyLabel="Confirming…" />
      </div>
    </Panel>
  );
  return (
    <Panel title="Did the session go ahead?">
      <p>Confirm it and {b.name} is paid. If something went wrong, report a problem instead and the payment stays held.</p>
      {left > 0 ? <p className={left < DAY ? s.soon : undefined}>{left < DAY && 'Less than a day left. '}If you do nothing, {b.name} is paid automatically on {at}, <TimeLeft left={left} /> from now.</p>
        : <p>The time to answer is over, so {b.name} is about to be paid automatically.</p>}
      <div className={s.buttons}><ButtonLink scroll={false} href={`${path}?step=confirm`}>Confirm session</ButtonLink><ButtonLink look="secondary" href={`${path}/report`}>Report a problem</ButtonLink></div>
    </Panel>
  );
}

/** Finished and paid for. The gamer can leave one review; the coach sees it. */
export async function Completed(seen: Seen) {
  const { b, viewer, role, now, currency, reports } = seen, report = reports.find((r) => r.about === 'session');
  const zone = viewer.zone, own = await getReview(viewer.id, b.id), itself = !!b.releaseAt && b.completedAt! >= b.releaseAt, until = reviewUntil(b.completedAt!);
  if (role === 'coach') return (
    <>
      {report ? <Problem {...seen} r={report} /> : <Panel title={b.paidOutAt ? `You’ve been paid ${formatExact(b.payout ?? 0, currency)}` : `Your payout of ${formatExact(b.payout ?? 0, currency)} is on its way`}>
        <p>{itself ? `The session was confirmed automatically on ${formatDay(b.completedAt!, zone)}, because nobody reported a problem.` : `${b.name} confirmed the session on ${formatDay(b.completedAt!, zone)}.`}</p>
      </Panel>}
      {own && <Card as="section"><h2 className={s.title}>{b.name}’s review</h2><div className={s.text}><Review review={own} zone={zone} /></div></Card>}
    </>
  );
  const done = itself ? `The session was confirmed automatically on ${formatDay(b.completedAt!, zone)}, and the payment was released to ${b.name}.` : `You confirmed the session on ${formatDay(b.completedAt!, zone)}, and the payment was released to ${b.name}.`;
  const again = <div className={s.buttons}><ButtonLink look={own || now >= until ? 'primary' : 'secondary'} href={bookHref(b.username, b.gameId)}>Book another time with {b.name}</ButtonLink></div>;
  if (report) return (
    <>
      <Problem {...seen} r={report} />
      {own ? <Card as="section"><h2 className={s.title}>Your review of {b.name}</h2><div className={s.text}><Review review={own} zone={zone} />{again}</div></Card>
        : now < until && <Card as="section"><h2 className={s.title}>How was your session with {b.name}?</h2><div className={s.text}><p>You can still leave a review. It’s shown on {b.name}’s profile with your username.</p><ReviewForm action={review.bind(null, b.id)} longest={LONGEST_REVIEW} until={formatDay(until, zone)} /></div></Card>}
    </>
  );
  if (own) return <Panel title={`Your review of ${b.name}`}><Review review={own} zone={zone} /><p>It’s on {b.name}’s profile with your username. Reviews can’t be edited once posted.</p>{again}</Panel>;
  if (now >= until) return <Panel title="This session is complete"><p>{done}</p>{again}</Panel>;
  return (
    <>
      <Panel title={`How was your session with ${b.name}?`}>
        <p>Your review helps other gamers choose. It’s shown on {b.name}’s profile with your username.</p>
        <ReviewForm action={review.bind(null, b.id)} longest={LONGEST_REVIEW} until={formatDay(until, zone)} />
      </Panel>
      <Card as="section"><h2 className={s.title}>This session is complete</h2><div className={s.text}><p>{done}</p>{again}</div></Card>
    </>
  );
}
const Review = ({ review: r, zone }: { review: OwnReview; zone: string }) => (
  <div className={s.review}><p><Stars value={r.stars} /><span>{formatDay(r.at, zone)}</span></p>{r.body && <p>{r.body}</p>}</div>
);
