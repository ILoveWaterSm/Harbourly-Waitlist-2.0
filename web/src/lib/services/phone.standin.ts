import { randomInt } from 'node:crypto';
import { db } from '../db';
import type { Phone } from './phone';
import { standInsAllowed } from './standin';

/** Pretends to be Twilio Verify: codes go to the local standin.phone_codes table and the server's log. Never runs on the live site. */
export function standInPhone(): Phone {
  if (!standInsAllowed()) throw new Error('The phone code stand-in cannot run here');
  const sql = db();
  return {
    async sendCode(phone) {
      if (phone.endsWith('0000')) return 'refused';   // for testing a number that can't get texts
      const code = String(randomInt(1_000_000)).padStart(6, '0');
      await sql`insert into standin.phone_codes (phone, code) values (${phone}, ${code}) on conflict (phone) do update set code = excluded.code, sent_at = now(), tries = 0`;
      console.log(`[stand-in] code for ${phone}: ${code}`);
      return 'sent';
    },
    async checkCode(phone, code) {
      const [row] = await sql<{ code: string; tries: number }[]>`
        update standin.phone_codes set tries = tries + 1 where phone = ${phone} and sent_at > now() - interval '10 minutes' returning code, tries`;
      if (!row) return 'expired';
      if (row.tries > 5) return 'wait';
      if (row.code !== code) return 'wrong';
      await sql`delete from standin.phone_codes where phone = ${phone}`;
      return 'right';
    },
  };
}
