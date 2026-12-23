import { db } from '../db';
import type { Email } from './email';
import { standInsAllowed } from './standin';

/** Pretends to be Resend: emails go to the local standin.emails table and their subjects and links to the server's log. Never runs on the live site. */
export function standInEmail(): Email {
  if (!standInsAllowed()) throw new Error('The email stand-in cannot run here');
  return {
    async send({ key, to, subject, html, text }) {
      if (to.startsWith('bounce')) throw new Error('Pretend the email service is down');
      await db()`insert into standin.emails (key, recipient, subject, html, plain) values (${key}, ${to}, ${subject}, ${html}, ${text}) on conflict (key) do nothing`;
      console.log(`[stand-in] email to ${to}: ${subject}`, text.match(/: (\S*\/\S+)$/m)?.[1] ?? '');
    },
  };
}
