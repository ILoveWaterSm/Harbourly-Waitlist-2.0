import 'server-only';
import type { Sql } from 'postgres';
import { getCoaches, getHours } from './coaches';
import { db, readAs, type Tx } from './db';
import { charge, COMMISSION } from './money';
import { putEmail, soon } from './outbox';
import { paymentsFor, paymentsNamed, type Message, type Payments, type Provider } from './services/payments';
import { siteUrl } from './services/standin';
import { freeTimes, LIMITS } from './time';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export type Booking = {
  id: string; status: string; startsAt: Date; holdEnds: Date; gameId: string; game: string; currency: string; price: number; fee: number; total: number;
  coach: string; coachUsername: string; coachAvatar: string | null; provider: Provider; payment: 'open' | 'paid' | 'failed' | 'expired' | 'returned' | null;
};
/** A booking as the gamer who made it sees it. Null if it isn't theirs. */
export async function getOwnBooking(gamerId: string, id: string): Promise<Booking | null> {
  if (!UUID.test(id)) return null;
  const [row] = await readAs(gamerId, (tx) => tx<Booking[]>`
    select b.id, b.status, b.starts_at as "startsAt", b.hold_expires_at as "holdEnds", b.game_id as "gameId", g.name as game, b.currency,
           b.price, p.platform_fee as fee, p.total, p.coach_name as coach, p.coach_username as "coachUsername", p.coach_avatar as "coachAvatar",
           p.coach_provider as provider, p.payment
    from bookings b join games g on g.id = b.game_id join booking_people p on p.booking_id = b.id where b.id = ${id} and b.gamer_id = ${gamerId}`);
  return row ?? null;
}
/** The time this gamer is holding with a coach right now, if any. */
export async function getOwnHold(gamerId: string, coachId: string) {
  const [row] = await readAs(gamerId, (tx) => tx<{ id: string; startsAt: Date; gameId: string }[]>`
    select id, starts_at as "startsAt", game_id as "gameId" from bookings
    where gamer_id = ${gamerId} and coach_id = ${coachId} and status = 'pending_payment' and hold_expires_at > now() order by created_at desc limit 1`);
  return row ?? null;
}

type Held = { booking: string } | { problem: 'taken' | 'gone' | 'coach' | 'own' | 'phone' };
/**
 * Holds one hour for a gamer, at today's price. Two people can't get the same hour: the database refuses the second.
 * Someone holds one time at once, so an earlier hold of theirs is let go.
 */
export async function holdTime(gamerId: string, username: string, gameId: string, start: Date): Promise<Held> {
  const sql = db(), [coach] = await getCoaches(null, username), listing = coach?.games.find((g) => g.gameId === gameId);
  if (!coach || !listing) return { problem: 'coach' };
  if (coach.id === gamerId) return { problem: 'own' };
  if (!(await sql`select 1 from accounts where id = ${gamerId} and phone_verified_at is not null and suspended_at is null and deletion_requested_at is null`).length) return { problem: 'phone' };

  type Mine = { id: string; same: boolean; hour: boolean };
  const mine = (from: Sql | Tx = sql) => from<Mine[]>`
    select id, coach_id = ${coach.id} and starts_at = ${start} as hour, coach_id = ${coach.id} and starts_at = ${start} and game_id = ${gameId} and hold_expires_at > now() as same
    from bookings where gamer_id = ${gamerId} and status = 'pending_payment'`;
  const before = await mine(), again = before.find((b) => b.same);
  if (again) return { booking: again.id };
  // Checked before anything is let go, as if the hour itself were free. Whether it is, the database decides below.
  const { weekly, taken } = (await getHours(null, [coach.id])).get(coach.id)!;
  const others = taken.filter((t) => t.getTime() !== start.getTime());
  if (!freeTimes(weekly, coach.zone, others).some((t) => t.getTime() === start.getTime())) return { problem: 'gone' };

  // The same hour for another game. If it has just been paid for, that's the booking they have.
  for (const b of before) if (b.hour && await letGo(b.id) !== 'released') return { booking: b.id };
  // Someone else's hold on this hour that has run out but hasn't been tidied away yet.
  for (const b of await sql<{ id: string }[]>`
    select b.id from bookings b join taken_hours t on t.booking_id = b.id
    where t.coach_id = ${coach.id} and t.starts_at = ${start} and b.status = 'pending_payment' and b.hold_expires_at <= now()`) await runOut(b.id);

  const { price, fee } = charge(listing.price);
  let booking: string, old: Mine[];
  try {
    [booking, old] = await sql.begin(async (tx): Promise<[string, Mine[]]> => {
      // One at a time for each gamer, so everyone who asks at once sees, and lets go of, what the one before them held.
      await tx`select pg_advisory_xact_lock(hashtextextended(${gamerId}, 0))`;
      const now = await mine(tx), twice = now.find((b) => b.same);
      if (twice) return [twice.id, []];                                      // the button pressed twice
      const [row] = await tx<{ id: string }[]>`
        insert into bookings (coach_id, gamer_id, game_id, starts_at, currency, price, platform_fee, commission_rate, hold_expires_at)
        values (${coach.id}, ${gamerId}, ${gameId}, ${start}, ${coach.currency}, ${price}, ${fee}, ${COMMISSION}, now() + ${LIMITS.hold} * interval '1 millisecond') returning id`;
      return [row!.id, now];
    }) as [string, Mine[]];
  } catch (e) {
    if ((e as { constraint_name?: string }).constraint_name !== 'taken_hours_pkey') throw e;
    return { problem: 'taken' };
  }
  // The new time is safe, so a hitch while letting go of an old one shouldn't stop them. It runs out by itself.
  for (const b of old) await letGo(b.id).catch((e: unknown) => console.error('Old hold not let go', e));
  return { booking };
}

type Released = 'released' | 'finishing' | 'kept';
/** The gamer chose another time. */
export const letGo = (id: string) => release(id, false);
/** The 30 minutes are over. Does nothing while they aren't, so it is safe to call at any time. */
export const runOut = (id: string) => release(id, true);

/**
 * Frees the hour, but only once its payment page is shut. 'finishing' means money is on its way, so the time stays theirs. If it
 * turns out to be paid already, that is acted on here, so a message that never arrives can't leave anyone charged and not booked.
 * The provider is asked before the booking is locked: a slow provider must not hold up the database.
 */
async function release(id: string, ranOut: boolean): Promise<Released> {
  const find = async (from: Sql | Tx, lock: boolean) => {
    const [b] = await from<{ status: string; gamer: string; over: boolean; username: string; game: string }[]>`
      select b.status, b.gamer_id as gamer, b.hold_expires_at <= now() as over, b.game_id as game, (select username from accounts where id = b.coach_id) as username
      from bookings b where b.id = ${id} ${lock ? from`for update of b` : from``}`;
    const [open] = await from<{ provider: Payments['name']; ref: string | null }[]>`select provider, provider_ref as ref from payments where booking_id = ${id} and status = 'open'`;
    const done: Released | null = b?.status !== 'pending_payment' ? (b?.status === 'expired' ? 'released' : 'kept') : ranOut && !b.over ? 'kept' : null;
    return { b: b!, open, done };
  };
  const { open, done } = await find(db(), false);
  if (done) return done;
  if (open?.ref) {
    const page = await paymentsNamed(open.provider).close(open.ref);
    if (page === 'finishing') {
      await db()`update bookings set payment_finishing = true where id = ${id} and status = 'pending_payment' and not payment_finishing`;
      return 'finishing';
    }
    if (page !== 'closed') await takeMessage(open.provider, page);
  }
  const freed = await db().begin(async (tx): Promise<Released | null> => {
    const now = await find(tx, true);
    if (now.done) return now.done;
    if (now.open?.ref && now.open.ref !== open?.ref) return null;            // a page was opened meanwhile: shut that one first
    await tx`update payments set status = 'expired' where booking_id = ${id} and status = 'open'`;
    await tx`update bookings set status = 'expired', payment_finishing = false where id = ${id}`;
    if (ranOut) await putEmail(tx, `hold_ended:${id}`, now.b.gamer, 'hold_ended', { booking: id, path: `/coaches/${now.b.username}/book?game=${now.b.game}` });
    return 'released';
  }) as Released | null;
  return freed ?? release(id, ranOut);
}
/** Tidies away every hold that has run out. For the timed job. In no order, so ones that keep failing can't block the rest. */
export async function runOutAll() {
  for (const { id } of await db()<{ id: string }[]>`select id from bookings where status = 'pending_payment' and hold_expires_at <= now() order by random() limit 100`)
    await runOut(id).catch((e: unknown) => console.error(`Hold ${id} not released`, e));
}

/** The provider's page for paying for a held booking. Asking again gives the same page, so a booking can't be paid for twice. Null once the hold is over. */
export async function startPayment(gamerId: string, id: string): Promise<string | null> {
  if (!UUID.test(id)) return null;
  const booking = await getOwnBooking(gamerId, id), sql = db();
  if (booking?.status !== 'pending_payment' || booking.holdEnds <= new Date()) return null;
  const site = siteUrl();
  // Written down first, on its own, so a payment is never made that we have no record of.
  await sql`insert into payments (booking_id, provider, amount, currency) values (${id}, ${paymentsFor(booking.provider).name}, ${booking.total}, ${booking.currency})
    on conflict (booking_id) where status = 'open' do nothing`;
  const [p] = await sql<{ id: string; provider: Payments['name']; url: string | null; email: string }[]>`
    select p.id, p.provider, p.checkout_url as url, (select email from auth.users where id = ${gamerId}) as email from payments p where p.booking_id = ${id} and p.status = 'open'`;
  if (!p) return null;
  if (p.url) return p.url;
  const service = paymentsNamed(p.provider), back = `${site}/checkout/${id}/return`;
  const page = await service.open({
    id: p.id, amount: booking.total, currency: booking.currency, title: `One-hour ${booking.game} session with ${booking.coach}`,
    email: p.email, until: booking.holdEnds, doneUrl: back, stoppedUrl: `${back}?stopped=1`,
  });
  // Nobody has the new page's address yet. It counts only if the time is still held and no other tab got here first.
  const url = await sql.begin(async (tx) => {
    const [b] = await tx<{ live: boolean }[]>`select status = 'pending_payment' and hold_expires_at > now() as live from bookings where id = ${id} for update`;
    if (!b?.live) return null;
    await tx`update payments set provider_ref = ${page.ref}, checkout_url = ${page.url} where id = ${p.id} and status = 'open' and checkout_url is null`;
    return (await tx<{ url: string }[]>`select checkout_url as url from payments where id = ${p.id} and status = 'open'`)[0]?.url ?? null;
  }) as string | null;
  if (url !== page.url) await service.close(page.ref).catch((e: unknown) => console.error('Spare payment page not closed', e));
  return url;
}

/**
 * Acts on a provider's message. This is the only thing that confirms a booking. Each message counts once, and if anything
 * here fails nothing is kept, so the provider sends it again. `release` passes on what it hears when it asks about a page.
 */
export async function takeMessage(provider: Payments['name'], m: Message) {
  await db().begin(async (tx) => {
    if (!(await tx`insert into provider_events (provider, event_id) values (${provider}, ${m.id}) on conflict do nothing returning 1`).length) return;
    const [known] = UUID.test(m.payment) ? await tx<{ booking: string }[]>`select booking_id as booking from payments where id = ${m.payment} and provider = ${provider}` : [];
    if (!known) throw new Error(`${provider} sent a message about a payment we don't know: ${m.payment}`);
    const [b] = await tx<{ id: string; status: string; gamer: string; coach: string; ahead: boolean }[]>`
      select id, status, gamer_id as gamer, coach_id as coach, starts_at > now() as ahead from bookings where id = ${known.booking} for update`;
    const [p] = await tx<{ status: string; ref: string | null; amount: number; currency: string }[]>`
      select status, provider_ref as ref, amount, currency from payments where id = ${m.payment}`;
    if (!b || !p) return;
    if (m.about === 'refund_failed') {
      // It counted as sent, and came back. It needs a person: the card or account it went to is probably closed.
      await tx`update transfers set status = 'failed', refused = true, last_error = 'Came back after it was sent' where payment_id = ${m.payment} and kind = 'refund' and provider_ref = ${m.ref}`;
      return console.error(`Refund ${m.ref} for payment ${m.payment} came back`);
    }
    if (m.about !== 'paid') {
      if (!p.ref || p.ref === m.ref) await tx`update payments set status = ${m.about} where id = ${m.payment} and status = 'open'`;
      await tx`update bookings set payment_finishing = false where id = ${b.id} and payment_finishing`;
      return;
    }
    const settled = p.status === 'paid' || p.status === 'returned';
    if (settled && p.ref === m.ref) return;
    if (settled) {
      const [extra] = await tx<{ id: string }[]>`
      insert into payments (booking_id, provider, provider_ref, provider_charge, status, amount, currency, paid_at)
      values (${b.id}, ${provider}, ${m.ref}, ${m.charge}, 'returned', ${m.amount}, ${m.currency}, now()) on conflict do nothing returning id`;
      return extra && giveBack(tx, b, extra.id, m);                           // none if this extra payment is already on its way back
    }

    // We ask for the exact amount, so this shouldn't happen. If it does, what was paid goes back instead of being stuck.
    const right = m.amount === p.amount && m.currency === p.currency;
    if (!right) console.error(`Payment ${m.payment} is for ${p.amount} ${p.currency}, but ${m.amount} ${m.currency} was paid. Giving it back.`);
    // Still held for them, even if the 30 minutes have just passed: the time is theirs until it's released.
    const theirs = right && b.status === 'pending_payment' && b.ahead;
    await tx`update payments set status = ${theirs ? 'paid' : 'returned'}, provider_ref = ${m.ref}, provider_charge = ${m.charge}, amount = ${m.amount}, currency = ${m.currency}, paid_at = now() where id = ${m.payment}`;
    if (!theirs) {
      if (b.status === 'pending_payment') await tx`update bookings set status = 'expired', payment_finishing = false where id = ${b.id}`;
      return giveBack(tx, b, m.payment, m);
    }
    await tx`update bookings set status = 'confirmed', payment_finishing = false, confirmed_at = now() where id = ${b.id}`;
    await putEmail(tx, `payment_received:${b.id}:gamer`, b.gamer, 'payment_received', { booking: b.id, as: 'gamer', path: `/sessions/${b.id}` });
    await putEmail(tx, `payment_received:${b.id}:coach`, b.coach, 'payment_received', { booking: b.id, as: 'coach', path: `/coach/sessions/${b.id}` });
  });
}
/** Money we can't use goes back in full: written here, sent afterwards by `sendRefunds`. */
async function giveBack(tx: Tx, b: { id: string; gamer: string }, payment: string, m: Message) {
  await tx`insert into transfers (booking_id, payment_id, kind, amount, currency) values (${b.id}, ${payment}, 'refund', ${m.amount}, ${m.currency})`;
  await putEmail(tx, `payment_returned:${payment}`, b.gamer, 'payment_returned', { booking: b.id, payment });
  soon(async () => (await import('./transfers')).sendRefunds());
}
