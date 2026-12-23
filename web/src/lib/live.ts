import 'server-only';
import type { BookingStatus } from '@/components/Status';
import { db, readAs, type Tx } from './db';
import { putEmail, soon } from './outbox';
import { calls, type CallMessage, type Leaving, type Ticket } from './services/calls';
import { sessionPath } from './sessions';
import { canJoin, endOf, LIMITS, releaseAt } from './time';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ms = (n: number) => db()`${n} * interval '1 millisecond'`;
/** The statuses a call can be open in. */
export const isOn = (status: string) => status === 'confirmed' || status === 'in_session';

// What the room shows ------------------------------------------------------

export type Said = { id: number; key: string; mine: boolean; body: string; at: number };
export type Coming = { mine: boolean; what: 'joined' | 'left' | 'dropped'; at: number };
export type Live = {
  now: number; status: BookingStatus; endAsked: 'me' | 'them' | null;
  said: Said[]; comings: Coming[];
  /** Whether the other person has been in the call at any time since the start. If not, it's a no-show. */
  came: boolean;
};
export type Visit = { mine: boolean; joined: Date; left: Date | null; how: Leaving | null };

/** Comings and goings worth telling. Changing device, or a new connection that overlaps the old one, is neither. */
export function comingsOf(visits: Visit[]): Coming[] {
  const inside = (v: Visit, t: Date) => visits.some((o) => o !== v && o.mine === v.mine && o.joined <= t && (!o.left || o.left > t || (o.how === 'switched' && o.left >= t)));
  return visits.flatMap((v): Coming[] => [
    ...(inside(v, v.joined) ? [] : [{ mine: v.mine, what: 'joined' as const, at: v.joined.getTime() }]),
    ...(v.left && (v.how === 'left' || v.how === 'dropped') && !inside(v, v.left) ? [{ mine: v.mine, what: v.how, at: v.left.getTime() }] : []),
  ]).sort((a, b) => a.at - b.at);
}
export const hasCome = (visits: Visit[], start: Date) => visits.some((v) => !v.mine && (!v.left || v.left > start));

const chat = (tx: Tx, who: string, id: string, after: number) => tx<(Omit<Said, 'id' | 'at'> & { id: string; at: Date })[]>`
  select id, key, sender_id = ${who} as mine, body, created_at as at from messages where booking_id = ${id} and id > ${after} order by id`
  .then((rows) => rows.map((m): Said => ({ ...m, id: Number(m.id), at: m.at.getTime() })));

/** The room as one of its two people sees it. `after` is the last message they already have. Ends the session first if its hour is over. */
export async function getLive(who: string, id: string, now: Date, after = 0): Promise<Live | null> {
  if (!UUID.test(id)) return null;
  const read = () => readAs(who, async (tx): Promise<(Live & { startsAt: Date }) | null> => {
    const [b] = await tx<{ status: BookingStatus; startsAt: Date; asked: string | null }[]>`
      select status, starts_at as "startsAt", end_requested_by as asked from bookings where id = ${id} and ${who}::uuid in (gamer_id, coach_id)`;
    if (!b) return null;
    const visits = await tx<Visit[]>`select account_id = ${who} as mine, joined_at as joined, left_at as left, how from attendance where booking_id = ${id} order by joined_at, id`;
    return { now: now.getTime(), startsAt: b.startsAt, status: b.status, endAsked: b.asked ? (b.asked === who ? 'me' : 'them') : null, said: await chat(tx, who, id, after), comings: comingsOf(visits), came: hasCome(visits, b.startsAt) };
  });
  let live = await read();
  if (live && isOn(live.status) && now >= endOf(live.startsAt)) { await endSessions({ id, now }); live = await read(); }
  if (!live) return null;
  const { startsAt: _, ...rest } = live;
  return rest;
}
/** The chat, to read again after the session. */
export const getChat = (who: string, id: string) => readAs(who, (tx) => chat(tx, who, id, 0));

// What the two people do ---------------------------------------------------

type Booking = { id: string; status: string; startsAt: Date; gamer: string; coach: string; asked: string | null };
/** Locks the booking, and gives it back only to its two people and only while its call may be open. */
async function open(tx: Tx, who: string, id: string, now: Date) {
  const [b] = await tx<Booking[]>`
    select id, status, starts_at as "startsAt", gamer_id as gamer, coach_id as coach, end_requested_by as asked from bookings where id = ${id} and ${who}::uuid in (gamer_id, coach_id) for update`;
  return b && isOn(b.status) && canJoin(now, b.startsAt) ? b : null;
}

/** Lets someone into the call, or null when it isn't open. */
export async function enter(who: string, name: string, id: string, now: Date): Promise<Ticket | null> {
  const b = await db().begin(async (tx) => {
    const b = await open(tx, who, id, now);
    // Written while the booking is locked, so a call can't open behind the back of whatever ends the session.
    if (b) await tx`insert into calls (booking_id) values (${id}) on conflict (booking_id) do update set closed_at = null`;
    return b;
  }) as Booking | null;
  return b && calls().ticket({ room: id, who, name, until: endOf(b.startsAt) });
}

export const LONGEST_MESSAGE = 2000;
/** Saves a chat message. The lock keeps ids in the order they're saved, so nobody's next look can skip one. */
export const say = (who: string, id: string, key: string, body: string, now: Date) => db().begin(async (tx) => {
  if (!await open(tx, who, id, now)) return false;
  await tx`insert into messages (booking_id, sender_id, key, body, created_at) values (${id}, ${who}, ${key}, ${body}, ${now}) on conflict (booking_id, sender_id, key) do nothing`;
  return true;
}) as Promise<boolean>;

export type Ending = 'ask' | 'withdraw' | 'keep' | 'agree';
/** Ending early takes both. Someone who asks when the other already has is agreeing; someone who agrees to a request just withdrawn changes nothing. */
export async function ending(who: string, id: string, what: Ending, now: Date) {
  const over = await db().begin(async (tx) => {
    const b = await open(tx, who, id, now);
    if (!b || now < b.startsAt) return false;
    const theirs = !!b.asked && b.asked !== who;
    if (theirs && (what === 'ask' || what === 'agree')) {
      await tx`update bookings set status = 'pending_confirmation', ended_at = ${now}, release_at = ${releaseAt(now)}, end_requested_by = null where id = ${id}`;
      await putEmail(tx, `session_ended:${id}`, b.gamer, 'session_ended', { booking: id, as: 'gamer', path: sessionPath('gamer', id) });
      return true;
    }
    if (what === 'ask') await tx`update bookings set end_requested_by = ${who} where id = ${id}`;
    if ((what === 'withdraw' && b.asked === who) || (what === 'keep' && theirs)) await tx`update bookings set end_requested_by = null where id = ${id}`;
    return false;
  });
  if (over) soon(closeCalls);
}

// What the call provider tells us ------------------------------------------

/** Writes down who was in the call and when. Messages can come twice, late or out of order; the visit's own id sorts them out. */
export async function takeCallMessage(m: CallMessage) {
  if (!UUID.test(m.room)) return;
  await db().begin(async (tx) => {
    const [b] = await tx<Booking[]>`select id, status, starts_at as "startsAt", gamer_id as gamer, coach_id as coach from bookings where id = ${m.room} for update`;
    if (!b) return;
    if (m.about === 'over') { await tx`update attendance set left_at = greatest(joined_at, ${m.at}), how = 'closed' where booking_id = ${b.id} and left_at is null and joined_at <= ${m.at}`; return; }
    if (m.who !== b.gamer && m.who !== b.coach) return;
    if (m.about === 'left') {
      await tx`insert into attendance (booking_id, account_id, visit, joined_at, left_at, how) values (${b.id}, ${m.who}, ${m.visit}, ${m.joined}, ${m.at}, ${m.how})
        on conflict (visit) do update set left_at = greatest(attendance.joined_at, excluded.left_at), how = excluded.how`;
      return;
    }
    await tx`insert into attendance (booking_id, account_id, visit, joined_at) values (${b.id}, ${m.who}, ${m.visit}, ${m.at}) on conflict (visit) do nothing`;
    // Someone waiting before the start doesn't begin the session: until then it can still be cancelled. startSessions picks them up.
    if (b.status === 'confirmed' && m.at >= b.startsAt) await tx`update bookings set status = 'in_session' where id = ${b.id}`;
  });
}

// For the timed job --------------------------------------------------------

/** Sessions whose start has come with someone already waiting in the call. */
export const startSessions = () => db()`
  update bookings b set status = 'in_session' where status = 'confirmed' and starts_at <= now() and starts_at > now() - interval '1 hour'
    and exists (select from attendance a where a.booking_id = b.id and (a.left_at is null or a.left_at > b.starts_at))`;

/** A session whose hour is over waits for the gamer to confirm, whether anyone joined or not. Paying out by itself after 72 hours is Stage 7. */
export async function endSessions(only?: { id: string; now: Date }) {
  const sql = db(), now = only ? sql`${only.now}::timestamptz` : sql`now()`;
  await sql`
    with ended as (
      update bookings set status = 'pending_confirmation', end_requested_by = null, ended_at = starts_at + interval '1 hour', release_at = starts_at + interval '1 hour' + ${ms(LIMITS.autoRelease)}
      where id in (select id from bookings where status in ('confirmed', 'in_session') and starts_at <= ${now} - interval '1 hour' ${only ? sql`and id = ${only.id}` : sql``} order by starts_at limit 500 for update skip locked)
      returning id, gamer_id)
    insert into emails (dedupe_key, account_id, kind, data)
    select 'session_ended:' || id, gamer_id, 'session_ended', jsonb_build_object('booking', id, 'as', 'gamer', 'path', '/sessions/' || id) from ended on conflict do nothing`;
  if (only) soon(closeCalls);
}

/** Shuts every call whose session is over, however it ended. One the provider can't shut now is tried again a minute later. */
export async function closeCalls() {
  const over = await db()<{ id: string }[]>`
    select c.booking_id as id from calls c join bookings b on b.id = c.booking_id where c.closed_at is null and b.status not in ('confirmed', 'in_session') order by c.opened_at limit 50`;
  let failed: unknown;
  for (const { id } of over) {
    try { await calls().close(id); } catch (e) { failed = e; continue; }
    await db()`update calls set closed_at = now() where booking_id = ${id}`;
    // In case the provider's own goodbyes never arrive. If they do, their times replace these.
    await db()`update attendance set left_at = greatest(joined_at, now()), how = 'closed' where booking_id = ${id} and left_at is null`;
  }
  if (failed) throw failed;
}
