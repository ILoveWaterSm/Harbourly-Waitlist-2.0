import { randomBytes } from 'node:crypto';
import { db } from '../db';
import type { Auth } from './auth';
import { standInsAllowed } from './standin';

/** Pretends to be Supabase Auth, using the local auth.users table. Never runs on the live site. */
export function standInAuth(): Auth {
  if (!standInsAllowed()) throw new Error('The sign-in stand-in cannot run here');
  const sql = db();
  return {
    async createUser(email, password) {
      const [row] = await sql<{ id: string }[]>`
        insert into auth.users (email, encrypted_password) values (${email}, crypt(${password}, gen_salt('bf', 6))) on conflict (email) do nothing returning id`;
      return row ?? 'taken';
    },
    async checkPassword(email, password) {
      const [row] = await sql<{ right: boolean; confirmed: boolean }[]>`
        select encrypted_password = crypt(${password}, encrypted_password) as right, email_confirmed_at is not null as confirmed
        from auth.users where email = ${email} and encrypted_password <> ''`;
      if (!row) await sql`select crypt(${password}, gen_salt('bf', 6))`;   // take as long for an unknown email
      return row?.right ? (row.confirmed ? 'ok' : 'unverified') : null;
    },
    async setPassword(id, password) {
      await sql`update auth.users set encrypted_password = crypt(${password}, gen_salt('bf', 6)) where id = ${id}`;
      return 'ok';
    },
    async confirmEmail(id) { await sql`update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = ${id}`; },
    async changeEmail(id, email) {
      try { await sql`update auth.users set email = ${email}, email_confirmed_at = now() where id = ${id}`; return 'ok'; }
      catch (e) { if ((e as { code?: string }).code === '23505') return 'taken'; throw e; }
    },
    // "Google" comes straight back with the verifier as its code; finishGoogle signs in as whoever the test-google cookie names.
    async startGoogle(returnTo) {
      const verifier = randomBytes(16).toString('hex');
      return { url: `${returnTo}?code=${verifier}`, verifier };
    },
    async finishGoogle(code, verifier) {
      if (code !== verifier) return null;
      const { cookies } = await import('next/headers');
      const email = (await cookies()).get('test-google')?.value ?? 'google.tester@example.com';
      // Like Supabase: a password set by someone who never proved the email is thrown away.
      const [row] = await sql<{ id: string }[]>`
        insert into auth.users (email, email_confirmed_at) values (${email}, now())
        on conflict (email) do update set email_confirmed_at = coalesce(users.email_confirmed_at, now()),
          encrypted_password = case when users.email_confirmed_at is null then null else users.encrypted_password end
        returning id`;
      return row!;
    },
  };
}
