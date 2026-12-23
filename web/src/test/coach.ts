import { db } from '../lib/db';

let n = 0;
const made: string[] = [];
/** Someone with an account of their own and nothing else yet. */
export async function newcomer(country = 'SG') {
  const username = `c${Date.now().toString(36)}${++n}`, sql = db();
  const [u] = await sql`insert into auth.users (email, email_confirmed_at) values (${`${username}@example.com`}, now()) returning id`;
  await sql`insert into accounts (id, username, first_name, last_name, date_of_birth, phone, phone_verified_at, country, time_zone, currency, terms_version, terms_accepted_at)
    select ${u!.id}, ${username}, 'New', 'Coach', '1999-01-01', c.dial_code || '80000000', now(), c.code, c.time_zone, c.currency, '2026-12', now() from countries c where c.code = ${country}`;
  made.push(u!.id);
  return { id: u!.id as string, username };
}
/** A coach the team has let in, who has nothing else done. */
export async function approved(country = 'SG') {
  const who = await newcomer(country), sql = db();
  await sql`insert into coaches (id, motivation) values (${who.id}, 'I like teaching.')`;
  const [g] = await sql`insert into coach_games (coach_id, game_id, rank) values (${who.id}, 'valorant', 'Immortal 2') returning id`;
  await sql`update coaches set status = 'submitted', submitted_at = now() where id = ${who.id}`; await sql`update coach_games set status = 'under_review' where id = ${g!.id}`; await sql`select team.approve_coach(${who.username})`;
  return { ...who, game: g!.id as string };
}
/** A coach gamers can book: everything done, one hour a week, Valorant at S$45. */
export async function live() {
  const who = await approved(), sql = db();
  await sql`update coaches set display_name = 'New Coach', bio = 'x', languages = '{English}', profile_done_at = now(), payout_provider = 'stripe', payout_account = ${'test_' + who.username}, payout_status = 'verified', payout_submitted = true where id = ${who.id}`;
  await sql`insert into availability values (${who.id}, 1, 19)`; await sql`update coach_games set price = 4500 where id = ${who.game}`; await sql`select go_live(${who.id})`;
  return who;
}
/** Takes away everyone made here, so tests that count coaches still can. */
export const goodbye = () => db().begin(async (tx) => {
  const theirs = tx`(select id from bookings where coach_id = any(${made}) or gamer_id = any(${made}))`;
  for (const t of ['transfers', 'payments', 'coach_incidents', 'disputes', 'reviews', 'taken_hours']) await tx`delete from ${tx(t)} where booking_id in ${theirs}`;
  await tx`delete from bookings where id in ${theirs}`; await tx`delete from auth.users where id = any(${made})`;
});
