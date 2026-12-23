import 'server-only';
import { db } from './db';
import { compose, layout, type Facts, type Request, type Told } from './emails';
import type { Currency } from './money';
import { email } from './services/email';
import { siteUrl } from './services/standin';

const TRIES = 10, BATCH = 5;
/** Their links work like a key, so they are wiped once sent. */
const SECRET = ['verify_email', 'reset_password', 'confirm_email'];
type Row = { id: string; key: string; to: string; zone: string; kind: string; data: Record<string, string>; attempts: number };

/**
 * Sends what is waiting in the outbox, a few at a time. Each email is claimed first, by moving its next try, so two runs at once can't
 * both send it. The words are put together now, so they match how the booking stands today.
 */
export async function sendEmails(most = 200) {
  const sql = db(), service = email(), site = siteUrl();
  let sent = 0;
  for (let taken = 0; taken < most; ) {
    const rows = await sql<Row[]>`
      with claimed as (
        update emails set attempts = attempts + 1, send_after = now() + least(power(2, attempts), 360) * interval '1 minute'
        where id in (select id from emails where sent_at is null and send_after <= now() and attempts < ${TRIES} order by send_after, id limit ${BATCH} for update skip locked)
        returning id, dedupe_key, account_id, kind, data, attempts, recipient)
      select c.id, c.dedupe_key as key, coalesce(c.recipient, u.email) as to, coalesce(a.time_zone, 'Asia/Singapore') as zone, c.kind, c.data, c.attempts
      from claimed c join auth.users u on u.id = c.account_id left join accounts a on a.id = c.account_id`;
    if (!rows.length) break;
    taken += rows.length;
    await Promise.all(rows.map(async (e) => {
      try {
        const letter = compose({ ...e, now: new Date(), ...await facts(e.data) });
        if (letter) { await service.send({ key: e.key, to: e.to, ...layout(letter, site) }); sent++; }
        await sql`update emails set sent_at = now(), recipient = null, skipped = ${!letter}, data = ${SECRET.includes(e.kind) ? sql`data - 'path'` : sql`data`} where id = ${e.id}`;
      } catch (err) { console.error(`Email ${e.id} (${e.kind}) not sent, try ${e.attempts} of ${TRIES}`, err); }
    }));
  }
  return sent;
}

async function facts(data: Record<string, string>): Promise<{ b?: Facts; request?: Request; report?: Told; returned?: { amount: number; currency: Currency } }> {
  if (!data.booking) return {};
  const sql = db(), money = (code: ReturnType<typeof sql>) => sql`json_build_object('code', ${code}, 'symbol', m.symbol, 'minorDigits', m.minor_digits, 'displayStep', m.display_step, 'perSgd', m.per_sgd)`;
  const [b] = await sql<Facts[]>`
    select b.id, b.status, b.starts_at as "startsAt", b.moved_from as "movedFrom", g.name as game, coalesce(c.display_name, ca.username) as coach, ga.username as gamer,
           ${money(sql`m.code`)} as currency, b.price, b.total, b.commission_rate::float8 as rate, b.release_at as "releaseAt", b.completed_at as "completedAt", exists (select from reviews r where r.booking_id = b.id) as reviewed, b.cancelled_by as "cancelledBy", b.gamer_refund as refund, b.coach_payout as "coachPayout"
    from bookings b join games g on g.id = b.game_id join currencies m on m.code = b.currency join coaches c on c.id = b.coach_id
    join accounts ca on ca.id = b.coach_id join accounts ga on ga.id = b.gamer_id where b.id = ${data.booking}`;
  const [request] = data.request ? await sql<Request[]>`select status, offered, expires_at as "replyBy" from reschedules where id = ${data.request}` : [];
  const [report] = data.report ? await sql<Told[]>`select filed_by as by, about, reason, description, status, outcome, respond_by as "respondBy", responded_at is not null as responded, team_note as note from disputes where id = ${data.report}` : [];
  const [returned] = data.payment ? await sql<{ amount: number; currency: Currency }[]>`select p.amount, ${money(sql`m.code`)} as currency from payments p join currencies m on m.code = p.currency where p.id = ${data.payment}` : [];
  return { b, request, report, returned };
}
