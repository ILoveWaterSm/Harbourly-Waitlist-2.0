import { ButtonLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Icon } from '@/components/Icon';
import { TimeLeft } from '@/components/TimeLeft';
import { formatExact } from '@/lib/money';
import { reasonName } from '@/lib/reasons';
import { canRespond, type File, type Report } from '@/lib/reports';
import { formatDay, formatTime } from '@/lib/time';
import type { Seen } from './Panel';
import s from './sessions.module.css';

const STAGE = { open: 'Open', under_review: 'Under review', resolved: 'Resolved' };
const ENDED = { refunded: 'refunded to gamer', paid: 'paid to coach', split: 'split in half', answered: 'answered' };
const BANK = 'It can take up to 10 working days to show, depending on your bank.';

/** A report about the session: how it stands, and both sides in their own words. Filed by either person. */
export function Problem(seen: Seen & { r: Report }) {
  const { r, b, role, now, viewer, path } = seen, zone = viewer.zone, mine = r.by === role, theirs = mine ? b.name : 'You', may = canRespond(r, role, now);
  const late = !r.response && (!r.respondBy || now >= r.respondBy || r.status === 'resolved'), quick = r.reason === 'coach_no_show';
  return (
    <Card lit as="section">
      <Head title={r.outcome ? outcome(seen) : mine ? 'Problem reported' : `${b.name} reported a problem`} r={r} />
      <div className={s.text}>
        {r.outcome ? <Settled {...seen} />
          : r.response ? <p>The team is reviewing the report, {mine ? `${b.name}’s` : 'your'} response and the session chat. You’ll both get an email with the outcome. The payment stays held until then.</p>
          : <p>{mine ? `The payment stays held, and nothing is released automatically, until ${quick && !late ? 'this is settled' : 'the team decides'}.` : `The payment stays held until ${quick && !late ? 'this is settled' : 'the team decides'}.${may ? ' You can send one response, with evidence if you have it. The team also reads the session chat.' : ''}`}</p>}
        <Said title={mine ? 'Your report' : `${b.name}’s report`} reason={reasonName(r.reason, r.about)} at={formatTime(r.sentAt, zone)} body={r.description} files={r.files.filter((f) => f.side === r.by)} />
        {r.response ? <Said title={mine ? `${b.name}’s response` : 'Your response'} at={formatTime(r.respondedAt!, zone)} body={r.response} files={r.files.filter((f) => f.side !== r.by)} />
          : <div className={s.said}><h3>{mine ? `${b.name}’s response` : 'Your response'}</h3>
              <div className={s.empty}><Icon name="clock" />{late ? <p>{theirs} didn’t respond.</p> : (
                <div><p><b>{mine ? `No response from ${b.name} yet` : 'You haven’t responded yet'}</b></p>
                  <p>{mine ? `${b.name} can send one response until` : 'Respond by'} <b>{formatTime(r.respondBy!, zone)}</b>, <TimeLeft left={r.respondBy!.getTime() - now.getTime()} /> from now. After that, {quick ? (mine ? 'you’re refunded in full automatically.' : `${b.name} is refunded in full automatically.`) : 'the team decides without it.'}</p></div>
              )}</div>
            </div>}
        {may && <div className={s.buttons}><ButtonLink href={`${path}/respond`}>Respond</ButtonLink></div>}
        {r.outcome && r.outcome !== 'paid' && role === 'gamer' && <div className={s.buttons}><ButtonLink look="secondary" href="/coaches">Browse coaches</ButtonLink></div>}
      </div>
    </Card>
  );
}
const outcome = ({ r, b, role }: Seen & { r: Report }) => (r.outcome === 'refunded' ? (role === 'gamer' ? 'You’ve been refunded in full' : `${b.name} was refunded in full`)
  : r.outcome === 'split' ? 'The price was split in half' : role === 'gamer' ? `The payment was released to ${b.name}` : 'The payment was released to you');
function Settled({ r, b, role, currency, viewer }: Seen & { r: Report }) {
  const money = (n: number | null) => <b>{formatExact(n ?? 0, currency)}</b>, gamer = role === 'gamer', silent = r.reason === 'coach_no_show' && !r.response && !r.note;
  return (
    <>
      {r.outcome === 'refunded' ? <p>{silent && `${gamer ? `${b.name} didn’t` : 'You didn’t'} respond in time. `}{gamer ? <>{money(b.refund)} is going back to the way you paid, including the platform fee. {BANK}</> : 'You aren’t paid for this session.'}</p>
        : r.outcome === 'split' ? <p>{gamer ? <>{b.name} is paid half their price for keeping the time free. You’re refunded {money(b.refund)}. {BANK}</> : <>You’re paid {money(b.payout)}: half your price, less Harbourly’s commission.</>}</p>
        : !gamer && <p>Your payout is {money(b.payout)}.</p>}
      <Note r={r} zone={viewer.zone} />
    </>
  );
}
const Note = ({ r, zone }: { r: Report; zone: string }) => (r.note ? <blockquote className={s.quote}><p>{r.note}</p><footer>The Harbourly team, {formatDay(r.resolvedAt!, zone)}</footer></blockquote> : null);
const Head = ({ title, r }: { title: string; r: Report }) => <div className={s.top}><h2 className={s.title}>{title}</h2><span className={r.outcome ? s.over : s.soon}>{STAGE[r.status]}{r.outcome && r.outcome !== 'answered' && `, ${ENDED[r.outcome]}`}</span></div>;

/** One side's own words. Never used for anything the app says itself. */
export function Said({ title, reason, at, body, files }: { title: string; reason?: string; at: string; body: string; files: File[] }) {
  return (
    <div className={s.said}><h3>{title}</h3>
      {reason && <p>{reason}</p>}
      <blockquote className={s.quote}><p>{body}</p><footer>Sent {at}</footer></blockquote>
      {files.length > 0 && <ul className={s.files}>{files.map((f) => <li key={f.id}><a href={`/api/uploads/${f.id}`} target="_blank" rel="noreferrer"><Icon name={f.mime === 'application/pdf' ? 'file' : 'image'} size={18} />{f.name}</a></li>)}</ul>}
    </div>
  );
}

/** Problems with the payment are between one person and Harbourly, so only that person ever sees these. */
export function PaymentProblem({ reports, viewer, b, settled }: Seen & { settled: boolean }) {
  return reports.filter((r) => r.about === 'payment' && (r.status === 'resolved') === settled).reverse().map((r) => (
    <Card key={r.id} as="section">
      <Head title={r.outcome ? 'Your payment problem is settled' : 'Payment problem reported'} r={r} />
      <div className={s.text}>
        {r.outcome ? <Note r={r} zone={viewer.zone} /> : <p>This is between you and Harbourly, so {b.name} isn’t involved. We’ll email you what we find.</p>}
        <Said title="Your report" reason={reasonName(r.reason, r.about)} at={formatTime(r.sentAt, viewer.zone)} body={r.description} files={r.files} />
      </div>
    </Card>
  ));
}
