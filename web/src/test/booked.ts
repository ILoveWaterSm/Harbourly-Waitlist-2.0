import { db } from '../lib/db';
import { HOUR, LIMITS } from '../lib/time';

export const idOf = async (u: string) => (await db()`select id from accounts where username = ${u}`)[0]!.id as string;
let hours = 0;
type Make = { coach?: string; gamer?: string; price?: number; fee?: number; currency?: string; game?: string; rate?: number; status?: string; more?: Record<string, unknown> };
/** A paid booking whose hour is over and which waits to be confirmed, each at an hour of its own. */
export async function booked({ coach = 'vexa', gamer = 'snapking', price = 4500, fee = 270, currency = 'SGD', game = 'valorant', rate = 0.12, status = 'pending_confirmation', more = {} }: Make = {}) {
  const sql = db(), start = (more.starts_at as Date | undefined) ?? new Date(Math.floor(Date.now() / HOUR) * HOUR - (2 + ++hours % 60) * HOUR), [c, g] = await Promise.all([idOf(coach), idOf(gamer)]), end = new Date(+start + HOUR);
  await sql`delete from taken_hours where coach_id = ${c} and starts_at = ${start}`;
  const [b] = await sql`insert into bookings ${sql({ coach_id: c, gamer_id: g, game_id: game, starts_at: start, status, currency, price, platform_fee: fee, commission_rate: rate, hold_expires_at: new Date(), confirmed_at: new Date(+start - 48 * HOUR), ended_at: end, release_at: new Date(+end + LIMITS.autoRelease), ...more })} returning id`;
  await sql`insert into payments (booking_id, provider, provider_ref, provider_charge, status, amount, currency, paid_at) values (${b!.id}, 'test', ${'ref_' + b!.id}, ${'ch_' + b!.id}, 'paid', ${price + fee}, ${currency}, now())`;
  return b!.id as string;
}
export const KAIRO = { coach: 'kairo.gg', price: 185000, fee: 11100, currency: 'PHP', game: 'mobile-legends' };
export const row = async (id: string) => (await db()`select * from bookings where id = ${id}`)[0]!;
export const money = async (id: string) => Object.fromEntries((await db()`select kind, amount, currency from transfers where booking_id = ${id}`).map((t) => [t.kind, `${t.amount} ${t.currency}`]));
export const mails = async (id: string) => (await db()`select kind, data->>'as' as "as" from emails where data->>'booking' = ${id} order by kind, data->>'as'`).map((m) => `${m.kind} ${m.as}`);
