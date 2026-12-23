import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import type { ReactNode } from 'react';
import { ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Avatar, Flag } from '@/components/Person';
import { Shell } from '@/components/Shell';
import { getReference } from '@/lib/coaches';
import { imageUrl } from '@/lib/images';
import { formatExact } from '@/lib/money';
import { NO_SHOW, reasonName } from '@/lib/reasons';
import { canRespond, getChoices, getReports, LONGEST_REPORT, type Report } from '@/lib/reports';
import { PROVIDER_NAMES } from '@/lib/services/payments';
import { getSession, sessionPath, type Role, type Session } from '@/lib/sessions';
import { SUPPORT_EMAIL } from '@/lib/terms';
import { formatClock, formatDay, formatSession, formatTime, inWords, LIMITS, noShowFrom, zoneName } from '@/lib/time';
import { clock, requireViewer, type Viewer } from '@/lib/viewer';
import { answerReport, report } from './actions';
import { Said } from './Problem';
import { ReportForm } from './ReportForm';
import s from './sessions.module.css';

export const reportMetadata: Metadata = { title: 'Report a problem' }, respondMetadata: Metadata = { title: 'Respond to a report' };
async function find(role: Role, id: string, page: string) {
  const path = sessionPath(role, id), viewer = await requireViewer(path + page), b = await getSession(viewer.id, role, id) ?? notFound();
  return { path, viewer, b, reports: await getReports(viewer.id, id), now: await clock() };
}

function Page({ viewer, path, title, lead, aside, children }: { viewer: Viewer; path: string; title: string; lead: ReactNode; aside: ReactNode; children: ReactNode }) {
  return (
    <Shell viewer={viewer} focus>
      <p className={s.back}><TextLink quiet href={path}>Back to session</TextLink></p>
      <h1>{title}</h1>
      <p className={s.lead}>{lead}</p>
      <div className={s.split}><div className={s.left}>{children}</div><aside className={s.side}>{aside}</aside></div>
    </Shell>
  );
}
function Who({ b, role, viewer, more }: { b: Session; role: Role; viewer: Viewer; more?: [string, ReactNode][] }) {
  return (
    <Card as="section"><h2 className="sr">Session</h2>
      <div className={s.with}><Avatar name={b.name} src={imageUrl(b.avatar)} size={48} /><div><b>{b.name}</b><small>{role === 'gamer' ? `@${b.username}` : <><Flag code={b.country} /> {b.countryName}</>}</small></div></div>
      <dl className={s.facts}>{([['Game', b.game], ['Time', formatSession(b.startsAt, viewer.zone)], ...(more ?? [])] as [string, ReactNode][]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    </Card>
  );
}
const Next = ({ steps }: { steps: ReactNode[] }) => <Card as="section"><h2 className={s.title}>What happens next</h2><ol className={s.steps}>{steps.map((x, i) => <li key={i}>{x}</li>)}</ol></Card>;
/** After sending: what was sent, and what follows. */
function Sent({ viewer, role, path, title, lead, facts, steps }: { viewer: Viewer; role: Role; path: string; title: string; lead: string; facts: [string, string][]; steps: ReactNode[] }) {
  return (
    <Shell viewer={viewer} focus>
      <h1>{title}</h1><p className={s.lead}>{lead}</p>
      <div className={`${s.ended} ${s.left}`}>
        <Card lit as="section"><h2 className="sr">What you sent</h2><dl className={`${s.facts} ${s.flat}`}>{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></Card>
        <Next steps={steps} />
        <div className={s.buttons}><ButtonLink href={path}>View session</ButtonLink><TextLink quiet href={role === 'gamer' ? '/dashboard' : '/coach/sessions'}>Back to {role === 'gamer' ? 'Dashboard' : 'Coach sessions'}</TextLink></div>
      </div>
    </Shell>
  );
}
const count = (n: number) => (n === 0 ? 'None' : n === 1 ? '1 file' : `${n} files`);
const decision = (role: Role, b: Session, r?: Report) => (r?.reason === 'gamer_no_show' ? `You’re both emailed the outcome. If the team agrees ${role === 'coach' ? `${b.name} didn’t` : 'you didn’t'} show up, the price is split in half.`
  : role === 'gamer' ? `You’re both emailed the outcome: a full refund to you, or the payment released to ${b.name}.` : `You’re both emailed the outcome: your payment released, or a full refund to ${b.name}.`);

export async function ReportPage({ role, id, asked }: { role: Role; id: string; asked: unknown }) {
  const { path, viewer, b, reports, now } = await find(role, id, '/report'), zone = viewer.zone, open = reports.find((r) => r.status !== 'resolved'), gamer = role === 'gamer';
  if (open && open.by !== role) redirect(`${path}/respond`);
  if (open) {
    const wait = open.status === 'open' && !!open.respondBy && now < open.respondBy;
    const facts: [string, string][] = [['Session', `${b.name}, ${b.game}`], ['Reason', reasonName(open.reason, open.about)], ['Sent', formatTime(open.sentAt, zone)], ['Evidence', count(open.files.filter((f) => f.side === role).length)]];
    return open.about === 'payment'
      ? <Sent viewer={viewer} role={role} path={path} title="We’ve got your report" lead={`We’ve emailed you a copy. This is between you and Harbourly, so ${b.name} isn’t involved.`} facts={facts} steps={[`We check the payment with ${PROVIDER_NAMES[b.provider]}.`, 'We email you what we found and what happens next.']} />
      : <Sent viewer={viewer} role={role} path={path} title="We’ve got your report" lead={`We’ve emailed you a copy and told ${b.name}. The payment stays held, and nothing is released automatically.`} facts={facts} steps={[
        ...(wait ? [<>{b.name} can send one response until <b>{formatTime(open.respondBy!, zone)}</b>.</>] : []),
        ...(open.reason === 'coach_no_show' && wait ? [`If ${b.name} doesn’t respond, you’re refunded in full automatically. If ${b.name} does, the team decides and emails you both.`] : [wait || open.response ? `The team reviews your report, ${b.name}’s response and the session chat.` : 'The team reviews your report and the session chat.', decision(role, b, open)]),
      ]} />;
  }
  const can = await getChoices(viewer.id, role, b, reports, now);
  if (!can.about) {
    const early = <>You can report a problem once the session is over.{gamer && <> If {b.name} hasn’t joined by {formatClock(noShowFrom(b.startsAt), zone)} {zoneName(zone)}, you can report a no-show then.</>}</>;
    return (
      <Page viewer={viewer} path={path} title="Report a problem" lead={{ early, here: <>{b.name} has been in the call, so this isn’t a no-show. If something is wrong, you can report it once the session is over.</>, closed: 'There’s nothing to report for this session now.', open: '' }[can.why]} aside={<Who b={b} role={role} viewer={viewer} />}>
        <div className={s.buttons}>{b.status === 'in_session' || b.status === 'confirmed' ? <ButtonLink href={path}>Back to session</ButtonLink> : <><ButtonLink href={path}>View session</ButtonLink><p className={s.small}>Something else? Write to {SUPPORT_EMAIL}.</p></>}</div>
      </Page>
    );
  }
  const only = can.reasons.length === 1, reasons = can.reasons.map((code) => ({ code, name: reasonName(code, can.about) })), form = { action: report.bind(null, role, id), reasons, longest: LONGEST_REPORT, label: 'What happened?' };
  if (only) return (
    <Page viewer={viewer} path={path} title="Report a no-show" lead={<>{b.name} hasn’t joined the session that started at {formatClock(b.startsAt, zone)} {zoneName(zone)}. Reporting it closes the session for both of you.</>}
      aside={<><Who b={b} role={role} viewer={viewer} more={[['Reason', reasons[0]!.name]]} /><Next steps={['The session closes. The payment stays held.', `${b.name} has ${inWords(LIMITS.noShowRespond)} to respond.`, <>If {b.name} doesn’t, you’re refunded <b>{formatExact(b.total!, (await getReference(viewer.id)).currencies.get(b.currency)!)}</b> in full automatically. If {b.name} does, the team decides and emails you both.</>]} /></>}>
      <Card lit as="section"><ReportForm {...form} hint="Anything the team should know, like when you joined and any messages you sent." send="Report a no-show" back={`/sessions/${id}/live`} backLabel="Keep waiting" /></Card>
    </Page>
  );
  if (can.about === 'payment') return (
    <Page viewer={viewer} path={path} title="Report a payment problem" lead={<>For problems with {gamer ? 'what you were charged or refunded' : 'your payout for this session'}. You can report them until <b>{formatDay(can.until!, zone)}</b>.</>}
      aside={<><Who b={b} role={role} viewer={viewer} more={[[gamer ? 'Paid' : 'Payout', formatExact((gamer ? b.total : b.payout)!, (await getReference(viewer.id)).currencies.get(b.currency)!)]]} /><Next steps={[`This is between you and Harbourly. ${b.name} isn’t involved.`, `We check the ${gamer ? 'payment' : 'payout'} with ${PROVIDER_NAMES[b.provider]}.`, 'We email you what we found and what happens next.']} /></>}>
      <Card lit as="section"><ReportForm {...form} hint="Say what you expected and what you see, with dates and amounts." send="Send report" back={path} backLabel="Cancel" /></Card>
    </Page>
  );
  const picked = asked === 'no-show' && can.reasons.includes(NO_SHOW[role]) ? NO_SHOW[role] : undefined;
  return (
    <Page viewer={viewer} path={path} title="Report a problem" lead={`Tell us what went wrong in your session with ${b.name}. ${gamer ? 'The' : 'Your'} payment stays held, and nothing is released automatically, until the team decides.`}
      aside={<><Who b={b} role={role} viewer={viewer} /><Next steps={[`${b.name} is told and can send one response within ${inWords(LIMITS.respond)}${gamer ? `, or ${inWords(LIMITS.noShowRespond)} if you report a no-show` : ''}.`, `The team reviews your report, ${b.name}’s response and the session chat.`, decision(role, b)]} /></>}>
      <Card lit as="section"><ReportForm {...form} picked={picked} hint="Say what happened and roughly when. Times help the team check the call and the chat." evidence="The team can read the session chat, so you don’t need screenshots of it." send="Send report" back={path} backLabel="Cancel" /></Card>
    </Page>
  );
}

export async function RespondPage({ role, id }: { role: Role; id: string }) {
  const { path, viewer, b, reports } = await find(role, id, '/respond'), zone = viewer.zone, r = reports.find((x) => x.about === 'session' && x.by !== role && x.status !== 'resolved');
  if (!r) redirect(path);
  const reason = reasonName(r.reason, r.about), until = 'Until then, the payment stays held.';
  if (r.respondedAt) return (
    <Sent viewer={viewer} role={role} path={path} title="Your response is with the team" lead={`We’ve told ${b.name} you’ve responded. You’ll both get an email with the outcome.`}
      facts={[['Session', `${b.name}, ${b.game}`], ['Report', reason], ['Responded', formatTime(r.respondedAt, zone)], ['Evidence', count(r.files.filter((f) => f.side === role).length)]]} steps={['The team reviews the report, your response and the session chat.', decision(role, b, r), until]} />
  );
  if (!canRespond(r, role, new Date())) redirect(path);
  return (
    <Page viewer={viewer} path={path} title={`Respond to ${b.name}’s report`} lead={<>You can send one response, with evidence if you have it, until <b>{formatTime(r.respondBy!, zone)}</b>. {r.reason === 'coach_no_show' ? `If you don’t, ${b.name} is refunded in full automatically.` : 'The team reads both sides and the session chat before deciding.'}</>}
      aside={<><Who b={b} role={role} viewer={viewer} /><Next steps={[`Your response goes to the team, and ${b.name} can read it.`, decision(role, b, r), until]} /></>}>
      <Card as="section"><div className={s.text}><Said title={`${b.name}’s report`} reason={reason} at={formatTime(r.sentAt, zone)} body={r.description} files={r.files.filter((f) => f.side === r.by)} /></div></Card>
      <Card lit as="section"><ReportForm action={answerReport.bind(null, role, id)} reasons={[]} label="Your response" hint="Say what happened from your side. You can only send one response, so include everything." longest={LONGEST_REPORT} send="Send response" back={path} backLabel="Not now" /></Card>
    </Page>
  );
}
