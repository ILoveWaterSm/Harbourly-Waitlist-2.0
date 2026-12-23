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
/** Takes away everyone made here, so tests that count coaches still can. */
export const goodbye = () => db()`delete from auth.users where id = any(${made})`;
