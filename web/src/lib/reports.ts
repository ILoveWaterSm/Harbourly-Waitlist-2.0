import 'server-only';
import { db, readAs, type Tx } from './db';
import { closeCalls, endSessions, hasCome, isOn, type Visit } from './live';
import { putEmail, soon } from './outbox';
import { LISTS, NO_SHOW, type About, type Reason } from './reasons';
import { sessionPath, type Role, type Session } from './sessions';
import { endOf, LIMITS, noShowFrom } from './time';
import { attach } from './uploads';

export const LONGEST_REPORT = 1000;
const other = (role: Role): Role => (role === 'gamer' ? 'coach' : 'gamer');
const ms = (n: number) => db()`${n} * interval '1 millisecond'`;

// Reading ------------------------------------------------------------------

export type File = { id: string; name: string; mime: string; side: Role };
export type Report = {
  id: string; by: Role; about: About; reason: Reason; description: string; status: 'open' | 'under_review' | 'resolved'; outcome: 'refunded' | 'paid' | 'split' | 'answered' | null;
  sentAt: Date; respondBy: Date | null; response: string | null; respondedAt: Date | null; note: string | null; resolvedAt: Date | null; files: File[];
};
/** The reports of a booking that this person may see, oldest first: both sides of one about the session, only their own about the payment. */
export const getReports = (who: string, id: string) => readAs(who, (tx) => tx<Report[]>`
  select d.id, d.filed_by as by, d.about, d.reason, d.description, d.status, d.outcome, d.created_at as "sentAt", d.respond_by as "respondBy", d.response, d.responded_at as "respondedAt", d.team_note as note, d.resolved_at as "resolvedAt",
         coalesce((select json_agg(json_build_object('id', u.id, 'name', u.file_name, 'mime', u.mime, 'side', f.side) order by u.created_at, u.id) from dispute_files f join uploads u on u.id = f.upload_id where f.dispute_id = d.id), '[]') as files
  from disputes d where d.booking_id = ${id} order by d.created_at, d.id`);
export const canRespond = (r: Report, role: Role, now: Date) => r.about === 'session' && r.by !== role && r.status !== 'resolved' && !r.respondedAt && !!r.respondBy && now < r.respondBy;

/** Until when this person can report a problem with the payment: 30 days from when the money was settled. Null if no money of theirs moved. */
export function paymentReportUntil(b: Pick<Session, 'status' | 'completedAt' | 'cancelledAt' | 'payout'>, role: Role, reports: Report[]) {
  const settled = b.completedAt ?? b.cancelledAt ?? (b.status === 'refunded' || b.status === 'split' ? reports.find((r) => r.about === 'session' && r.resolvedAt)?.resolvedAt : null);
  return settled && (role === 'gamer' || b.payout) ? new Date(settled.getTime() + LIMITS.paymentProblem) : null;
}

export type Choices = { about: About; reasons: Reason[]; until: Date | null } | { about: null; why: 'open' | 'early' | 'here' | 'closed' };
/** What can be reported at this moment. `came` is whether the other person was ever in the call. */
export function choices(b: Pick<Session, 'status' | 'startsAt' | 'completedAt' | 'cancelledAt' | 'payout'>, role: Role, reports: Report[], came: boolean, now: Date): Choices {
  if (reports.some((r) => r.status !== 'resolved')) return { about: null, why: 'open' };
  if (isOn(b.status) && now < endOf(b.startsAt)) {
    if (role === 'gamer' && now >= noShowFrom(b.startsAt) && !came) return { about: 'session', reasons: [NO_SHOW.gamer], until: null };
    return { about: null, why: role === 'gamer' && came ? 'here' : 'early' };
  }
  if (b.status === 'pending_confirmation') return { about: 'session', reasons: LISTS.session[role].filter((r) => r !== NO_SHOW[role] || !came), until: null };
  const until = paymentReportUntil(b, role, reports);
  return until && now < until ? { about: 'payment', reasons: LISTS.payment[role], until } : { about: null, why: 'closed' };
}
const came = async (tx: Tx, who: string, id: string, start: Date) => hasCome(await tx<Visit[]>`select account_id = ${who} as mine, joined_at as joined, left_at as left, how from attendance where booking_id = ${id}`, start);
export const getChoices = async (who: string, role: Role, b: Session, reports: Report[], now: Date) => choices(b, role, reports, await readAs(who, (tx) => came(tx, who, b.id, b.startsAt)), now);

// Writing ------------------------------------------------------------------

type Row = Pick<Session, 'id' | 'status' | 'startsAt' | 'completedAt' | 'cancelledAt' | 'payout'> & { gamer: string; coach: string };
const lock = async (tx: Tx, who: string, id: string) => {
  const [b] = await tx<Row[]>`select id, status, starts_at as "startsAt", completed_at as "completedAt", cancelled_at as "cancelledAt", coach_payout as payout, gamer_id as gamer, coach_id as coach
    from bookings where id = ${id} and (gamer_id = ${who} or (coach_id = ${who} and status not in ('pending_payment', 'expired'))) for update`;
  return b ? { b, role: (b.gamer === who ? 'gamer' : 'coach') as Role } : null;
};
const tell = (tx: Tx, b: Row, role: Role, kind: string, report: string, page = '') => putEmail(tx, `${kind}:${report}:${role}`, b[role], kind, { booking: b.id, report, as: role, path: sessionPath(role, b.id) + page });

class Undo extends Error {}
export type Filed = 'done' | 'gone' | 'files';
/** Reports a problem. A report about the session holds the payment until it's settled, and closes a call that's still open. */
export async function fileReport(who: string, id: string, reason: string, description: string, files: string[], now: Date): Promise<Filed> {
  await endSessions({ id, now });                                   // if the hour is over, this is a report from after the session
  try {
    return await db().begin(async (tx): Promise<Filed> => {
      const found = await lock(tx, who, id);
      if (!found) return 'gone';
      const { b, role } = found, past = await tx<Report[]>`select about, status, resolved_at as "resolvedAt" from disputes where booking_id = ${id} and (about = 'session' or filed_by = ${role}) order by created_at`;   // the other's payment problem is not ours to know of
      const can = choices(b, role, past, await came(tx, who, id, b.startsAt), now);
      if (!can.about || !can.reasons.includes(reason as Reason)) return 'gone';
      const session = can.about === 'session', quick = reason === 'coach_no_show', answer = quick ? LIMITS.noShowRespond : LIMITS.respond;
      const [d] = await tx<{ id: string }[]>`
        insert into disputes (booking_id, filed_by, about, reason, description, respond_by, auto_refund_at)
        values (${id}, ${role}, ${can.about}, ${reason}, ${description}, ${session ? tx`now() + ${ms(answer)}` : null}, ${quick ? tx`now() + ${ms(answer)}` : null}) returning id`;
      if (!await attach(tx, who, d!.id, role, files)) throw new Undo();
      if (session) {
        await tx`update bookings set status = 'disputed', end_requested_by = null, ended_at = coalesce(ended_at, ${now}) where id = ${id}`;
        await tell(tx, b, other(role), 'report_received', d!.id, '/respond');
      }
      await tell(tx, b, role, 'report_sent', d!.id);
      if (isOn(b.status)) soon(closeCalls);
      return 'done';
    }) as Filed;
  } catch (e) {
    if (e instanceof Undo) return 'files';
    throw e;
  }
}

/** The other person's one answer to a report. From here the team decides, also about a no-show. */
export async function respond(who: string, id: string, response: string, files: string[]): Promise<Filed> {
  try {
    return await db().begin(async (tx): Promise<Filed> => {
      const found = await lock(tx, who, id);
      if (!found) return 'gone';
      const [d] = await tx<{ id: string }[]>`
        update disputes set response = ${response}, responded_at = clock_timestamp(), status = 'under_review', auto_refund_at = null
        where booking_id = ${id} and about = 'session' and filed_by = ${other(found.role)} and status <> 'resolved' and responded_at is null and respond_by > clock_timestamp() returning id`;
      if (!d) return 'gone';
      if (!await attach(tx, who, d.id, found.role, files)) throw new Undo();
      await tell(tx, found.b, other(found.role), 'report_answered', d.id);
      return 'done';
    }) as Filed;
  } catch (e) {
    if (e instanceof Undo) return 'files';
    throw e;
  }
}

/**
 * For the timed job: the time to respond is over. A coach who was reported as never having come, and says nothing, means a full refund.
 * If the call's own record says they did come, a person looks at it instead. So does a person for every other report.
 */
export async function closeResponses() {
  const due = await db()<{ id: string; booking: string }[]>`select id, booking_id as booking from disputes where status = 'open' and about = 'session' and respond_by <= now() order by random() limit 200`;
  let refunds = false;
  for (const { id, booking } of due) await db().begin(async (tx) => {
    const [b] = await tx<{ start: Date; gamer: string }[]>`select starts_at as start, gamer_id as gamer from bookings where id = ${booking} for update`;
    const [d] = await tx<{ refund: boolean }[]>`select auto_refund_at <= now() as refund from disputes where id = ${id} and status = 'open' and responded_at is null and respond_by <= now() for update`;
    if (!b || !d) return;
    if (d.refund && !await came(tx, b.gamer, booking, b.start)) { await tx`select settle_dispute(${id}, 'refunded', null)`; refunds = true; }
    else await tx`update disputes set status = 'under_review', auto_refund_at = null where id = ${id}`;
  }).catch((e: unknown) => console.error(`Report ${id} not moved on`, e));
  if (refunds) soon(async () => { await (await import('./transfers')).sendRefunds(); await (await import('./mailer')).sendEmails(); });
}
