import 'server-only';
import { createHash } from 'node:crypto';
import { headers } from 'next/headers';
import { db } from './db';
import { DAY, HOUR, LIMITS, MINUTE } from './time';

/** How often something may be tried: this many times, in this long. */
const RULES = {
  loginHere: [5, 15 * MINUTE],      // one email from one address
  loginEmail: [100, HOUR],          // one email from anywhere: high, so nobody can lock someone else out easily
  loginIp: [50, 15 * MINUTE],
  signupIp: [20, HOUR],
  mailGap: [1, LIMITS.linkResend],
  mail: [5, HOUR],                  // emailed links to one address
  mailIp: [30, HOUR],
  codeGap: [1, LIMITS.codeResend],
  codeUser: [5, HOUR],
  codeUserDay: [10, DAY],
  codePhone: [5, HOUR],
  codeIp: [20, HOUR],
  codeTry: [10, HOUR],
  hold: [20, HOUR],                 // times held by one person, so nobody can block a calendar
  pay: [40, HOUR],
  manage: [30, HOUR],               // cancelling and asking for new times
  review: [30, HOUR],
  report: [15, HOUR],               // reports and responses
  account: [60, HOUR],
  username: [3, 30 * DAY],          // so nobody hops between names
  draft: [600, HOUR],               // an application saves itself while it's typed
  payout: [30, HOUR],               // trips to the payout provider
  profile: [120, HOUR],
  upload: [40, HOUR],
  check: [80, HOUR],                // looking at a file that has arrived, which is a lot of work
  join: [120, HOUR],                // tickets into a call, which a bad connection uses up quickly
  chat: [40, MINUTE],
  ending: [60, HOUR],
} as const satisfies Record<string, readonly [number, number]>;
type Rule = keyof typeof RULES;
type Try = [Rule, string];

const keyOf = ([rule, who]: Try) => `${rule}:${createHash('sha256').update(who).digest('base64url')}`;

/** Counts one try against each rule. False if any is used up. Safe when many arrive at once. */
export async function allowed(...tries: Try[]) {
  for (const t of tries) {
    const [most, window] = RULES[t[0]];
    const [row] = await db()<{ count: number }[]>`
      insert into attempts values (${keyOf(t)}, 1, now() + ${window} * interval '1 millisecond')
      on conflict (key) do update set
        count = case when attempts.resets_at <= now() then 1 else attempts.count + 1 end,
        resets_at = case when attempts.resets_at <= now() then excluded.resets_at else attempts.resets_at end
      returning count`;
    if (row!.count > most) return false;
  }
  return true;
}
export const forget = async (...tries: Try[]) => { await db()`delete from attempts where key = any(${tries.map(keyOf)}) or resets_at < now() - interval '1 day'`; };

/** The visitor's address. Vercel sets x-forwarded-for itself, so it can't be made up there. One IPv6 home counts as one. */
export async function visitorIp() {
  const ip = (await headers()).get('x-forwarded-for')?.split(',')[0]!.trim() || '127.0.0.1';
  return ip.includes(':') && !ip.includes('.') ? ip.split(':').slice(0, 4).join(':') + '::' : ip;
}
