import 'server-only';
import { db } from './db';
import { withNext } from './next';
import { mailSoon } from './outbox';
import { hash, newToken } from './session';
import { LIMITS } from './time';

export type AuthUser = { id: string; email: string; verified: boolean; hasPassword: boolean };
export async function userByEmail(email: string): Promise<AuthUser | null> {
  const [row] = await db()<AuthUser[]>`
    select id, email, email_confirmed_at is not null as verified, coalesce(encrypted_password, '') <> '' as "hasPassword" from auth.users where email = ${email}`;
  return row ?? null;
}

/** Puts an email in the outbox. `data.path` is a page on this site; the sender adds the address in front. `to` is only for an address that isn't the account's own. */
export async function queueEmail(userId: string, kind: string, data: Record<string, string> = {}, to: string | null = null) {
  await db()`insert into emails (dedupe_key, account_id, kind, data, recipient) values (${`${kind}:${newToken()}`}, ${userId}, ${kind}, ${db().json(data)}, ${to})`;
  mailSoon();
}

type Kind = 'verify' | 'reset' | 'email';
/** Emails a link that works once. Asking again makes earlier links of that kind useless. */
export async function emailLink(userId: string, kind: 'verify' | 'reset', { browser, next }: { browser?: string; next?: string | null } = {}) {
  const token = newToken(), life = kind === 'verify' ? LIMITS.verifyLink : LIMITS.resetLink;
  await dropLinks(userId, kind);
  await db()`insert into auth_links (token_hash, user_id, kind, browser_hash, expires_at)
    values (${hash(token)}, ${userId}, ${kind}, ${browser ? hash(browser) : null}, now() + ${life} * interval '1 millisecond')`;
  const page = kind === 'verify' ? '/verify-email' : '/reset-password';
  await queueEmail(userId, kind === 'verify' ? 'verify_email' : 'reset_password', { path: withNext(`${page}?token=${token}`, next ?? null) });
}
/** Sends the link that proves a new address, to that address. The account keeps its old one until then. */
export async function emailNewAddress(userId: string, email: string) {
  const token = newToken();
  await dropLinks(userId, 'email');
  await db()`insert into auth_links (token_hash, user_id, kind, email, expires_at) values (${hash(token)}, ${userId}, 'email', ${email}, now() + ${LIMITS.verifyLink} * interval '1 millisecond')`;
  await queueEmail(userId, 'confirm_email', { path: `/account/email/confirm?token=${token}` }, email);
}
/** The new address behind a link, if it still works and belongs to this person. */
export async function newAddress(token: string, userId: string) {
  const [row] = await db()<{ email: string }[]>`select email from auth_links where token_hash = ${hash(token)} and kind = 'email' and user_id = ${userId} and used_at is null and expires_at > now()`;
  return row?.email ?? null;
}
export const dropLinks = async (userId: string, kind: Kind) => { await db()`delete from auth_links where user_id = ${userId} and kind = ${kind} and used_at is null`; };

export async function linkState(token: string, kind: Kind): Promise<'good' | 'used' | 'bad'> {
  const [row] = await db()<{ used: boolean; good: boolean }[]>`
    select used_at is not null as used, expires_at > now() as good from auth_links where token_hash = ${hash(token)} and kind = ${kind}`;
  return row?.used ? 'used' : row?.good ? 'good' : 'bad';
}
/** Uses the link up. Of two people clicking at once, one gets it. */
export async function claimLink(token: string, kind: Kind) {
  const [row] = await db()<{ userId: string; browser: string | null }[]>`
    update auth_links set used_at = now() where token_hash = ${hash(token)} and kind = ${kind} and used_at is null and expires_at > now()
    returning user_id as "userId", browser_hash as browser`;
  return row ?? null;
}
/** Gives it back, when what it was for didn't work. */
export const releaseLink = async (token: string) => { await db()`update auth_links set used_at = null where token_hash = ${hash(token)}`; };
