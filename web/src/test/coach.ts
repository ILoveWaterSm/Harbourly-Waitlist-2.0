import { db } from '../lib/db';

let n = 0;
/** Someone with an account of their own and nothing else yet. */
export async function newcomer(country = 'SG') {
  const username = `c${Date.now().toString(36)}${++n}`, sql = db();
  const [u] = await sql`insert into auth.users (email, email_confirmed_at) values (${`${username}@example.com`}, now()) returning id`;
  await sql`insert into accounts (id, username, first_name, last_name, date_of_birth, phone, phone_verified_at, country, time_zone, currency, terms_version, terms_accepted_at)
    select ${u!.id}, ${username}, 'New', 'Coach', '1999-01-01', c.dial_code || '80000000', now(), c.code, c.time_zone, c.currency, '2026-12', now() from countries c where c.code = ${country}`;
  return { id: u!.id as string, username };
}
