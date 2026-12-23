import 'server-only';
import { getCoaches, getHours } from './coaches';
import { db, readAs, type Tx } from './db';
import { charge, COMMISSION } from './money';
import { putEmail } from './outbox';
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
           b.price, b.platform_fee as fee, b.total, p.coach_name as coach, p.coach_username as "coachUsername", p.coach_avatar as "coachAvatar",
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
  if (!(await sql`select 1 from accounts where id = ${gamerId} and phone_verified_at is not null and suspended_at is null`).length) return { problem: 'phone' };

  type Mine = { id: string; same: boolean; hour: boolean };
  const mine = () => sql<Mine[]>`
    select id, coach_id = ${coach.id} and starts_at = ${start} as hour, coach_id = ${coach.id} and starts_at = ${start} and game_id = ${gameId} and hold_expires_at > now() as same
    from bookings where gamer_id = ${gamerId} and status = 'pending_payment'`;
  const before = await mine(), again = before.find((b) => b.same);
  if (again) return { booking: again.id };
  // Gone, unless it went to this same person: the button pressed twice.
  const gone = async (): Promise<Held> => { const twice = (await mine()).find((b) => b.same); return twice ? { booking: twice.id } : { problem: 'taken' }; };
  for (const b of before) if (b.hour && await letGo(b.id) === 'finishing') return { booking: b.id };
  // Someone else's hold on this hour that has run out but hasn't been tidied away yet.
  for (const b of await sql<{ id: string }[]>`
    select b.id from bookings b join taken_hours t on t.booking_id = b.id
    where t.coach_id = ${coach.id} and t.starts_at = ${start} and b.status = 'pending_payment' and b.hold_expires_at <= now()`) await runOut(b.id);

  const { weekly, taken } = (await getHours(null, [coach.id])).get(coach.id)!;
  if (taken.some((t) => t.getTime() === start.getTime())) return gone();
  if (!freeTimes(weekly, coach.zone, taken).some((t) => t.getTime() === start.getTime())) return { problem: 'gone' };
  const { price, fee } = charge(listing.price);
  let booking: string;
  try {
    const [row] = await sql<{ id: string }[]>`
      insert into bookings (coach_id, gamer_id, game_id, starts_at, currency, price, platform_fee, commission_rate, hold_expires_at)
      values (${coach.id}, ${gamerId}, ${gameId}, ${start}, ${coach.currency}, ${price}, ${fee}, ${COMMISSION}, now() + ${LIMITS.hold} * interval '1 millisecond') returning id`;
    booking = row!.id;
  } catch (e) {
    if ((e as { constraint_name?: string }).constraint_name !== 'taken_hours_pkey') throw e;
    return gone();
  }
  // The new time is safe, so a hitch while letting go of an old one shouldn't stop them. It runs out by itself.
  for (const b of before) if (!b.hour) await letGo(b.id).catch((e: unknown) => console.error('Old hold not let go', e));
  return { booking };
}

type Released = 'released' | 'finishing' | 'kept';
/** The gamer chose another time. */
export const letGo = (id: string) => release(id, false);
/** The 30 minutes are over. Does nothing while they aren't, so it is safe to call at any time. */
export const runOut = (id: string) => release(id, true);

/** Frees the hour, but only once its payment page is shut: 'finishing' means money is already on its way, so the time stays theirs. */
function release(id: string, ranOut: boolean): Promise<Released> {
  return db().begin(async (tx): Promise<Released> => {
    const [b] = await tx<{ status: string; gamer: string; over: boolean; username: string; game: string }[]>`
      select b.status, b.gamer_id as gamer, b.hold_expires_at <= now() as over, b.game_id as game, (select username from accounts where id = b.coach_id) as username
      from bookings b where b.id = ${id} for update of b`;
    if (b?.status !== 'pending_payment') return b?.status === 'expired' ? 'released' : 'kept';
    if (ranOut && !b.over) return 'kept';
    const [open] = await tx<{ provider: Payments['name']; ref: string | null }[]>`select provider, provider_ref as ref from payments where booking_id = ${id} and status = 'open'`;
    if (open?.ref && await paymentsNamed(open.provider).close(open.ref) === 'finishing') return 'finishing';
    await tx`update payments set status = 'expired' where booking_id = ${id} and status = 'open'`;
    await tx`update bookings set status = 'expired' where id = ${id}`;
    if (ranOut) await putEmail(tx, `hold_ended:${id}`, b.gamer, 'hold_ended', { booking: id, path: `/coaches/${b.username}/book?game=${b.game}` });
    return 'released';
  }) as Promise<Released>;
}
/** Tidies away every hold that has run out. For the timed job (Stage 5). One that fails doesn't stop the rest. */
export async function runOutAll() {
  for (const { id } of await db()<{ id: string }[]>`select id from bookings where status = 'pending_payment' and hold_expires_at <= now() order by hold_expires_at limit 100`)
    await runOut(id).catch((e: unknown) => console.error(`Hold ${id} not released`, e));
}

/** The provider's page for paying for a held booking. Asking again gives the same page, so a booking can't be paid for twice. Null once the hold is over. */
export async function startPayment(gamerId: string, id: string): Promise<string | null> {
  if (!UUID.test(id)) return null;
  // Written down first, on its own, so a payment is never made that we have no record of.
  const booking = await getOwnBooking(gamerId, id);
  if (booking?.status !== 'pending_payment' || booking.holdEnds <= new Date()) return null;
  const service = paymentsFor(booking.provider), site = siteUrl();
  await db()`insert into payments (booking_id, provider, amount, currency) values (${id}, ${service.name}, ${booking.total}, ${booking.currency})
    on conflict (booking_id) where status = 'open' do nothing`;
  return db().begin(async (tx) => {
    const [b] = await tx<{ live: boolean; email: string }[]>`
      select b.status = 'pending_payment' and b.hold_expires_at > now() as live, (select email from auth.users where id = b.gamer_id) as email from bookings b where b.id = ${id} for update of b`;
    const [p] = await tx<{ id: string; provider: Payments['name']; url: string | null }[]>`select id, provider, checkout_url as url from payments where booking_id = ${id} and status = 'open'`;
    if (!b?.live || !p) return null;
    if (p.url) return p.url;
    const back = `${site}/checkout/${id}/return`;
    const page = await paymentsNamed(p.provider).open({
      id: p.id, amount: booking.total, currency: booking.currency, title: `One-hour ${booking.game} session with ${booking.coach}`,
      email: b.email, until: booking.holdEnds, doneUrl: back, stoppedUrl: `${back}?stopped=1`,
    });
    await tx`update payments set provider_ref = ${page.ref}, checkout_url = ${page.url} where id = ${p.id}`;
    return page.url;
  }) as Promise<string | null>;
}

/**
 * Acts on a provider's message. This is the only thing that confirms a booking. Each message counts once, and if anything
 * here fails nothing is kept, so the provider sends it again.
 */
export function takeMessage(provider: Payments['name'], m: Message) {
  return db().begin(async (tx) => {
    if (!(await tx`insert into provider_events (provider, event_id) values (${provider}, ${m.id}) on conflict do nothing returning 1`).length) return;
    const [known] = UUID.test(m.payment) ? await tx<{ booking: string }[]>`select booking_id as booking from payments where id = ${m.payment} and provider = ${provider}` : [];
    if (!known) throw new Error(`${provider} sent a message about a payment we don't know: ${m.payment}`);
    const [b] = await tx<{ id: string; status: string; gamer: string; coach: string; ahead: boolean }[]>`
      select id, status, gamer_id as gamer, coach_id as coach, starts_at > now() as ahead from bookings where id = ${known.booking} for update`;
    const [p] = await tx<{ status: string; ref: string | null; amount: number; currency: string }[]>`
      select status, provider_ref as ref, amount, currency from payments where id = ${m.payment}`;
    if (!b || !p) return;
    if (m.about !== 'paid') {
      if (!p.ref || p.ref === m.ref) await tx`update payments set status = ${m.about} where id = ${m.payment} and status = 'open'`;
      return;
    }
    if (m.amount !== p.amount || m.currency !== p.currency) throw new Error(`Payment ${m.payment} is for ${p.amount} ${p.currency}, but ${m.amount} ${m.currency} was paid`);
    const settled = p.status === 'paid' || p.status === 'returned';
    if (settled && p.ref === m.ref) return;
    if (settled) return giveBack(tx, b, (await tx<{ id: string }[]>`
      insert into payments (booking_id, provider, provider_ref, provider_charge, status, amount, currency, paid_at)
      values (${b.id}, ${provider}, ${m.ref}, ${m.charge}, 'returned', ${m.amount}, ${m.currency}, now()) returning id`)[0]!.id, m);

    // Still held for them, even if the 30 minutes have just passed: the time is theirs until it's released.
    const theirs = b.status === 'pending_payment' && b.ahead;
    await tx`update payments set status = ${theirs ? 'paid' : 'returned'}, provider_ref = ${m.ref}, provider_charge = ${m.charge}, paid_at = now() where id = ${m.payment}`;
    if (!theirs) {
      if (b.status === 'pending_payment') await tx`update bookings set status = 'expired' where id = ${b.id}`;
      return giveBack(tx, b, m.payment, m);
    }
    await tx`update bookings set status = 'confirmed', confirmed_at = now() where id = ${b.id}`;
    await putEmail(tx, `payment_received:${b.id}:gamer`, b.gamer, 'payment_received', { booking: b.id, as: 'gamer', path: `/sessions/${b.id}` });
    await putEmail(tx, `payment_received:${b.id}:coach`, b.coach, 'payment_received', { booking: b.id, as: 'coach', path: `/coach/sessions/${b.id}` });
  });
}
/** Money we can't use goes back in full: written here, sent by the refund job (Stage 5). */
async function giveBack(tx: Tx, b: { id: string; gamer: string }, payment: string, m: Message) {
  await tx`insert into transfers (booking_id, payment_id, kind, amount, currency) values (${b.id}, ${payment}, 'refund', ${m.amount}, ${m.currency})`;
  await putEmail(tx, `payment_returned:${payment}`, b.gamer, 'payment_returned', { booking: b.id, payment });
}
