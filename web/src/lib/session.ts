import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { cache } from 'react';
import { db } from './db';
import { DAY, LIMITS } from './time';

const live = process.env.NODE_ENV === 'production';
/** __Host- makes the browser refuse the cookie unless it is secure and set by this exact site. */
const NAME = live ? '__Host-session' : 'session';
const base = { httpOnly: true, secure: live, sameSite: 'lax', path: '/' } as const;

export const newToken = () => randomBytes(32).toString('base64url');
export const hash = (token: string) => createHash('sha256').update(token).digest('base64url');

/** Logs this browser in. Refuses anyone whose email isn't proven, whichever way they came. */
export async function startSession(userId: string) {
  await endSession();
  const token = newToken();
  const made = await db()`
    insert into sessions (token_hash, user_id, expires_at)
    select ${hash(token)}, id, now() + ${LIMITS.session} * interval '1 millisecond' from auth.users where id = ${userId} and email_confirmed_at is not null
    returning user_id`;
  if (!made.length) throw new Error('No session for an unproven email');
  // The cookie outlives the session on purpose: a dead session can then be told apart from never having logged in.
  (await cookies()).set(NAME, token, { ...base, maxAge: 400 * DAY / 1000 });
}
export async function endSession() {
  const jar = await cookies(), token = jar.get(NAME)?.value;
  if (!token) return;
  await db()`delete from sessions where token_hash = ${hash(token)}`;
  jar.set(NAME, '', { ...base, maxAge: 0 });
}
/** Logs someone out everywhere, after their password changes. */
export const endAllSessions = async (userId: string) => { await db()`delete from sessions where user_id = ${userId}`; };

/** The same, except this browser. */
export const endOtherSessions = async (userId: string) => { await db()`delete from sessions where user_id = ${userId} and token_hash <> ${hash((await cookies()).get(NAME)?.value ?? '')}`; };

/** Who this browser is logged in as, or null. `ended` means it was logged in once and that session is over. */
export const readSession = cache(async (): Promise<{ userId: string | null; ended: boolean }> => {
  const token = (await cookies()).get(NAME)?.value;
  if (!token) return { userId: null, ended: false };
  const [row] = await db()<{ userId: string; ageing: boolean }[]>`
    select user_id as "userId", expires_at < now() + ${LIMITS.session - DAY} * interval '1 millisecond' as ageing
    from sessions where token_hash = ${hash(token)} and expires_at > now()`;
  if (row?.ageing) await db()`update sessions set expires_at = now() + ${LIMITS.session} * interval '1 millisecond' where token_hash = ${hash(token)}`;
  return { userId: row?.userId ?? null, ended: !row };
});

/** A small secret kept in this browser between two steps of signing up or in. */
export async function keep(name: 'pending' | 'google', value: Record<string, string | null>, ms: number) {
  (await cookies()).set(name, JSON.stringify(value), { ...base, maxAge: ms / 1000 });
}
export async function kept(name: 'pending' | 'google'): Promise<Record<string, unknown> | null> {
  try { const v = JSON.parse((await cookies()).get(name)?.value ?? 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; }
}
export const drop = async (name: 'pending' | 'google') => { (await cookies()).delete(name); };
