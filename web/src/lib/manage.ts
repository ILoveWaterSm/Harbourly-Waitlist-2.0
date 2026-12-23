import 'server-only';
import { runOut } from './bookings';
import { getHours } from './coaches';
import { db, type Tx } from './db';
import { settle } from './money';
import { putEmail, soon } from './outbox';
import { sessionPath, type Role } from './sessions';
import { canOffer, canReschedule, cancelResult, freeTimes, LIMITS, replyBy } from './time';

export const MOST_OFFERS = 3;
type Booking = {
  id: string; status: string; startsAt: Date; movedFrom: Date | null; gamer: string; coach: string; role: Role; now: Date;
  price: number; fee: number; rate: number; currency: string;
};
type Asked = { id: string; by: Role; offered: Date[]; open: boolean; mayLeave: boolean };

/** Locks the booking first, then says who is asking. Null if it isn't theirs. The database's clock decides every limit. */
async function lock(tx: Tx, who: string, id: string): Promise<{ b: Booking; request: Asked | null } | null> {
  const [b] = await tx<Omit<Booking, 'role'>[]>`
    select id, status, starts_at as "startsAt", moved_from as "movedFrom", gamer_id as gamer, coach_id as coach, price, platform_fee as fee, commission_rate::float8 as rate, currency, clock_timestamp() as now
    from bookings where id = ${id} and (gamer_id = ${who} or (coach_id = ${who} and status not in ('pending_payment', 'expired'))) for update`;
  if (!b) return null;
  const [request] = await tx<Asked[]>`
    select id, requested_by as by, offered, status = 'open' and expires_at > ${b.now} as open, requested_by = 'coach' and status = 'declined' and kept_at is null as "mayLeave"
    from reschedules where booking_id = ${id} order by created_at desc, id limit 1`;
  return { b: { ...b, role: b.gamer === who ? 'gamer' : 'coach' }, request: request ?? null };
}
const facing = (role: Role): Role => (role === 'gamer' ? 'coach' : 'gamer');
const mailTo = (tx: Tx, b: Booking, role: Role, kind: string, key: string, data: Record<string, string> = {}) =>
  putEmail(tx, `${kind}:${key}:${role}`, role === 'gamer' ? b.gamer : b.coach, kind, { ...data, booking: b.id, as: role, path: sessionPath(role, b.id) });

/** Ends the open request, if any, and gives back the times it held. */
async function closeRequest(tx: Tx, booking: string, status: 'declined' | 'withdrawn' | 'expired') {
  await tx`update reschedules set status = ${status}, answered_at = now() where booking_id = ${booking} and status = 'open'`;
  await tx`delete from taken_hours where booking_id = ${booking} and reason = 'offer'`;
}

export type Outcome = 'refunded' | 'split';
export type Cancelled = 'done' | 'gone' | 'changed';
/**
 * Cancels a booking and writes down where the money goes. `expected` is what the person was shown: if the last hour has begun
 * since, nothing happens and they are shown the new amount first. The refund itself is sent afterwards.
 */
export async function cancelBooking(who: string, id: string, expected: Outcome): Promise<Cancelled> {
  const done = await db().begin(async (tx): Promise<Cancelled> => {
    const found = await lock(tx, who, id), b = found?.b;
    if (!b || b.status !== 'confirmed') return 'gone';
    const result = cancelResult(b.now, b.startsAt, b.role, !!found.request?.mayLeave);
    if (!result) return 'gone';
    if (result !== expected) return 'changed';

    const [paid] = await tx<{ id: string }[]>`select id from payments where booking_id = ${id} and status = 'paid'`;
    if (!paid) throw new Error(`Booking ${id} is confirmed but has no payment`);
    const { gamerRefund, coachPayout } = result === 'split' ? settle.split(b.price, b.rate) : settle.refunded(b.price, b.fee);
    await closeRequest(tx, id, 'withdrawn');
    await tx`update bookings set status = 'cancelled', cancelled_at = ${b.now}, cancelled_by = ${b.role}, gamer_refund = ${gamerRefund}, coach_payout = ${coachPayout} where id = ${id}`;
    for (const [kind, amount] of [['refund', gamerRefund], ['payout', coachPayout]] as const)
      if (amount > 0) await tx`insert into transfers (booking_id, payment_id, kind, amount, currency) values (${id}, ${paid.id}, ${kind}, ${amount}, ${b.currency})`;
    for (const role of ['gamer', 'coach'] as const) await mailTo(tx, b, role, 'booking_cancelled', id);

    // Counted against the coach (DECISIONS.md, "Coach reliability"). Inside 24 hours it counts like a no-show.
    if (b.role === 'coach') {
      const late = !canReschedule(b.now, b.startsAt);
      await tx`insert into coach_incidents (coach_id, booking_id, kind) values (${b.coach}, ${id}, ${late ? 'cancelled_late' : 'cancelled'})`;
      if (late) {
        const [reset] = await tx`update coaches c set new_coach_progress = 0 from (select id from coaches where id = ${b.coach} and new_coach_until is null and new_coach_progress > 0 for update) old where c.id = old.id returning c.id`;
        if (reset) await mailTo(tx, b, 'coach', 'new_coach_reset', id);
      }
    }
    return 'done';
  }) as Cancelled;
  if (done === 'done') soon(async () => (await import('./transfers')).sendRefunds());
  return done;
}

export type Offer = 'done' | 'gone' | 'closed' | 'taken' | 'count';
/** Asks the other person to move the session to one of up to three of the coach's free times. The times are held until they answer. */
export async function askToMove(who: string, id: string, times: Date[]): Promise<Offer> {
  const offered = [...new Set(times.map((t) => t.getTime()))].sort((a, b) => a - b).map((t) => new Date(t)), sql = db();
  if (!offered.length || offered.length > MOST_OFFERS) return 'count';
  const [booking] = await sql<{ coach: string; zone: string }[]>`
    select b.coach_id as coach, a.time_zone as zone from bookings b join accounts a on a.id = b.coach_id where b.id = ${id} and ${who}::uuid in (b.gamer_id, b.coach_id)`;
  if (!booking) return 'gone';
  // Holds that ran out but haven't been tidied away. This may ask a payment provider, so it comes before any lock.
  for (const h of await sql<{ id: string }[]>`
    select b.id from bookings b join taken_hours t on t.booking_id = b.id
    where t.coach_id = ${booking.coach} and t.starts_at = any(${offered}) and b.status = 'pending_payment' and b.hold_expires_at <= now()`) await runOut(h.id);
  const { weekly, taken } = (await getHours(null, [booking.coach])).get(booking.coach)!;
  try {
    return await sql.begin(async (tx): Promise<Offer> => {
      const found = await lock(tx, who, id), b = found?.b;
      if (!b || b.status !== 'confirmed') return 'gone';
      if (b.movedFrom || found.request?.open || !canReschedule(b.now, b.startsAt)) return 'closed';
      const free = new Set(freeTimes(weekly, booking.zone, taken, b.now).map((t) => t.getTime()));
      if (offered.some((t) => !free.has(t.getTime()) || !canOffer(b.now, t))) return 'taken';
      await closeRequest(tx, id, 'expired');                                 // one that lapsed a moment ago
      const [r] = await tx<{ id: string }[]>`insert into reschedules (booking_id, requested_by, offered, expires_at) values (${id}, ${b.role}, ${offered}, ${replyBy(b.now, b.startsAt)}) returning id`;
      for (const t of offered) await tx`insert into taken_hours values (${b.coach}, ${t}, ${id}, 'offer')`;
      await mailTo(tx, b, facing(b.role), 'move_requested', r!.id, { request: r!.id });
      return 'done';
    }) as Offer;
  } catch (e) {
    if ((e as { constraint_name?: string }).constraint_name === 'taken_hours_pkey') return 'taken';
    throw e;
  }
}

export type Answer = 'done' | 'gone' | 'late';
/** The other person picks one of the times, or declines with null. 'late' means that time is now too close. */
export function answerMove(who: string, id: string, request: string, pick: Date | null) {
  return db().begin(async (tx): Promise<Answer> => {
    const found = await lock(tx, who, id), b = found?.b, r = found?.request;
    if (!b || b.status !== 'confirmed' || !r?.open || r.id !== request || r.by === b.role) return 'gone';
    if (!pick) {
      await closeRequest(tx, id, 'declined');
      await mailTo(tx, b, r.by, 'move_declined', r.id);
      return 'done';
    }
    if (!r.offered.some((t) => t.getTime() === pick.getTime())) return 'gone';
    if (!stillPossible(b.now, pick)) return 'late';
    await tx`update reschedules set status = 'accepted', accepted_time = ${pick}, answered_at = now() where id = ${r.id}`;
    // The database gives back every hour this booking held and takes the new one, together.
    await tx`update bookings set starts_at = ${pick}, moved_from = ${b.startsAt} where id = ${id}`;
    for (const role of ['gamer', 'coach'] as const) await mailTo(tx, b, role, 'move_accepted', r.id);
    return 'done';
  }) as Promise<Answer>;
}
/** An offered time can pass, or come too close, while the request waits. The same notice as for a new booking. */
export const stillPossible = (now: Date, time: Date) => time.getTime() - now.getTime() >= LIMITS.earliestBooking;

export function withdrawMove(who: string, id: string, request: string) {
  return db().begin(async (tx) => {
    const found = await lock(tx, who, id), r = found?.request;
    if (!found || !r?.open || r.id !== request || r.by !== found.b.role) return false;
    await closeRequest(tx, id, 'withdrawn');
    return true;
  }) as Promise<boolean>;
}
/** After declining the coach's times: keep the original one. From here the usual cancellation rules apply. */
export function keepTime(who: string, id: string, request: string) {
  return db().begin(async (tx) => {
    const found = await lock(tx, who, id);
    if (found?.b.role === 'gamer' && found.request?.mayLeave && found.request.id === request) await tx`update reschedules set kept_at = now() where id = ${request}`;
  });
}

/** For the timed job: requests nobody answered. The original time stands. */
export async function expireMoves() {
  const late = await db()<{ booking: string; id: string }[]>`select booking_id as booking, id from reschedules where status = 'open' and expires_at <= now() order by random() limit 200`;
  for (const { booking, id } of late) await db().begin(async (tx) => {
    const [b] = await tx<Booking[]>`select id, gamer_id as gamer, coach_id as coach from bookings where id = ${booking} for update`;
    const [r] = await tx<{ by: Role }[]>`select requested_by as by from reschedules where id = ${id} and status = 'open'`;
    if (!b || !r) return;
    await closeRequest(tx, booking, 'expired');
    await mailTo(tx, b, r.by, 'move_expired', id);
  });
}
