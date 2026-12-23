import 'server-only';
import type { CoachStatus } from './apply';
import { db, readAs, type Tx } from './db';
import { allowed, forget } from './limits';
import { claimLink, dropLinks, emailNewAddress, newAddress, queueEmail, releaseLink, userByEmail } from './links';
import { putEmail } from './outbox';
import { passwordProblem, readEmail, readName, readUsername } from './people';
import { auth } from './services/auth';

export type Account = {
  first: string; last: string; username: string; avatar: string | null; phone: string; country: string; countryName: string; zone: string; currency: string;
  email: string; /** False for someone who has only ever logged in with Google. */ hasPassword: boolean;
  coach: CoachStatus | null; /** The country and currency can't change any more: a payout account or a price depends on them. */ fixed: boolean;
};
export async function getAccount(who: string): Promise<Account> {
  const [[a], [u]] = await Promise.all([
    readAs(who, (tx) => tx<Omit<Account, 'email' | 'hasPassword'>[]>`
      select a.first_name as first, a.last_name as last, a.username, a.avatar_path as avatar, a.phone, a.country, n.name as "countryName", a.time_zone as zone, a.currency, c.status as coach,
             coalesce(c.payout_account is not null or c.payout_started_at is not null, false) or exists (select from coach_games g where g.coach_id = a.id and g.price is not null) as fixed
      from accounts a join countries n on n.code = a.country left join coaches c on c.id = a.id where a.id = ${who}`),
    db()<{ email: string; hasPassword: boolean }[]>`select email, coalesce(encrypted_password, '') <> '' as "hasPassword" from auth.users where id = ${who}`,
  ]);
  return { ...a!, ...u! };
}

type Fields = Record<string, string>;
/** What to tell them, or null when it's done. */
export type Told = { fields?: Fields; error?: string } | null;
const NEEDED = 'Enter your current password.', LATER = 'Too many tries. Wait 15 minutes, then try again.';

export async function saveNames(who: string, typed: { first: unknown; last: unknown; username: unknown }): Promise<Told> {
  const first = readName(typed.first), last = readName(typed.last), name = readUsername(typed.username);
  const fields: Fields = { ...(!first && { first: 'Enter your first name.' }), ...(!last && { last: 'Enter your last name.' }), ...('problem' in name && { username: name.problem }) };
  if ('problem' in name || Object.keys(fields).length) return { fields };
  const taken = { fields: { username: `${name.username} is taken. Try another.` } };
  const [holder] = await db()<{ id: string }[]>`select id from accounts where username = ${name.username}`;
  if (holder && holder.id !== who) return taken;
  if (!holder && !(await allowed(['username', who]))) return { fields: { username: 'You’ve changed your username several times this month. Keep this one for now.' } };
  try { await db()`update accounts set first_name = ${first}, last_name = ${last}, username = ${name.username} where id = ${who}`; } catch (e) {
    if ((e as { code?: string }).code === '23505') return taken;      // someone else took it a moment ago
    throw e;
  }
  return null;
}

/** Asks for the password again before anything that could take the account away from its owner. */
async function proves(who: string, password: unknown, ip: string): Promise<{ email: string; problem?: Told }> {
  const { email } = await getAccount(who), here = `${ip} ${email}`;
  if (typeof password !== 'string' || !password) return { email, problem: { fields: { current: NEEDED } } };
  if (!(await allowed(['loginIp', ip], ['loginHere', here], ['loginEmail', email]))) return { email, problem: { error: LATER } };
  if (password.length > 200 || await auth(ip).checkPassword(email, password) !== 'ok') return { email, problem: { fields: { current: 'That isn’t your current password.' } } };
  await forget(['loginHere', here]);
  return { email };
}

/** Sends a link to the new address. Whether it already has an account is said only in the email itself, never on the page. */
export async function askForEmail(who: string, typed: unknown, password: unknown, ip: string): Promise<Told> {
  const email = readEmail(typed), now = await getAccount(who);
  const wrong = !email ? 'Enter your full email address, like name@example.com.' : email === now.email ? 'That’s the email you have now.' : null;
  if (!email || wrong) return { fields: { email: wrong!, ...(!password && { current: NEEDED }) } };
  const { problem } = await proves(who, password, ip); if (problem) return problem;
  if (!(await allowed(['mailGap', email]))) return { error: 'We sent a link there a moment ago. Give it a minute to arrive.' };
  if (!(await allowed(['mail', email], ['mail', who], ['mailIp', ip]))) return { error: 'That’s several emails in a short time. Try again in an hour.' };
  const holder = await userByEmail(email);
  if (holder) { await dropLinks(who, 'email'); await queueEmail(holder.id, 'email_in_use', { path: '/login' }); } else await emailNewAddress(who, email);
  return null;
}

/** ma•••@example.com: enough to recognise, without giving the whole address to whoever reads the old inbox. */
export const masked = (email: string) => email.replace(/^(.{1,2})[^@]*/, '$1•••');

/** The button on the page the link opens. The old address is told, and links sent to it stop working. */
export async function finishEmail(who: string, token: string, ip: string): Promise<'done' | 'taken' | 'gone'> {
  const email = await newAddress(token, who); if (!email || !await claimLink(token, 'email')) return 'gone';
  const before = (await getAccount(who)).email;
  try { if (await auth(ip).changeEmail(who, email) === 'taken') return 'taken'; } catch (e) { await releaseLink(token); throw e; }
  await queueEmail(who, 'email_changed', { now: masked(email) }, before);
  await Promise.all([dropLinks(who, 'reset'), dropLinks(who, 'verify')]);
  return 'done';
}

export async function changePassword(who: string, current: unknown, next: unknown, ip: string): Promise<Told> {
  const { email, problem } = await proves(who, current, ip), weak = passwordProblem(next, email) ?? (next === current ? 'That’s the password you have now. Choose a new one.' : null);
  if (problem?.error) return problem;
  if (problem || weak) return { fields: { ...problem?.fields, ...(weak && { password: weak }) } };
  if (await auth(ip).setPassword(who, next as string) === 'weak') return { fields: { password: 'That password is easy to guess. Try a few unrelated words.' } };
  await dropLinks(who, 'reset');
  await queueEmail(who, 'password_changed', { kept: '1' });
  return null;
}

/** Remembers the number a code went to. The account keeps its old one until the code is right. */
export const rememberPhone = (who: string, phone: string) => db()`insert into phone_checks (user_id, phone) values (${who}, ${phone}) on conflict (user_id) do update set phone = excluded.phone, sent_at = now(), verified_at = null`;
export const askedPhone = async (who: string) => (await db()<{ phone: string }[]>`select phone from phone_checks where user_id = ${who}`)[0]?.phone ?? null;
export const savePhone = (who: string, phone: string) => db().begin(async (tx) => {
  const [asked] = await tx`delete from phone_checks where user_id = ${who} and phone = ${phone} returning phone`;
  if (asked) await tx`update accounts set phone = ${phone}, phone_verified_at = now() where id = ${who}`;
});

export type Place = { code: string; name: string; dialCode: string; currency: string; zone: string; coaches: boolean };
export const getPlaces = (who: string) => readAs(who, async (tx) => [...await tx<Place[]>`select code, name, dial_code as "dialCode", currency, time_zone as zone, payout_provider is not null as coaches from countries order by name`]);

/** Where they are. A coach's currency is always their country's, and once money depends on either, only support can change them. */
export async function saveHome(who: string, typed: { country: unknown; zone: unknown; currency: unknown }): Promise<Told> {
  const [now, places, [zone]] = await Promise.all([getAccount(who), getPlaces(who), db()<{ name: string }[]>`select name from pg_timezone_names where name = ${String(typed.zone)}`]);
  if (!zone) return { fields: { zone: 'Choose a time zone.' } };
  if (now.fixed) { await db()`update accounts set time_zone = ${zone.name} where id = ${who}`; return null; }
  const place = places.find((p) => p.code === typed.country);
  if (!place) return { fields: { country: 'Choose the country you live in.' } };
  if (now.coach && !place.coaches && place.code !== now.country) return { fields: { country: `Coaching isn’t available in ${place.name} yet, so your coach profile can’t move there.` } };
  const currency = now.coach ? place.currency : (await db()<{ code: string }[]>`select code from currencies where code = ${String(typed.currency)}`)[0]?.code;
  if (!currency) return { fields: { currency: 'Choose a currency.' } };
  try { await db()`update accounts set country = ${place.code}, time_zone = ${zone.name}, currency = ${currency} where id = ${who}`; } catch (e) {
    if ((e as { code?: string }).code === '23514') return { fields: { country: 'Your payouts or prices were set a moment ago, so this can’t change here any more.' } };
    throw e;
  }
  return null;
}

/** What has to end before an account can go: someone is waiting for them, or money is still on its way. */
export type Open = { asGamer: number; asCoach: number; reports: number; payouts: number };
const stillOpen = async (tx: Tx, who: string) => (await tx<Open[]>`
  select count(*) filter (where gamer_id = ${who} and status <> 'disputed')::int as "asGamer", count(*) filter (where coach_id = ${who} and status <> 'disputed')::int as "asCoach",
    count(*) filter (where status = 'disputed')::int + (select count(*)::int from disputes d join bookings p on p.id = d.booking_id where d.about = 'payment' and d.status <> 'resolved' and ${who} = case d.filed_by when 'gamer' then p.gamer_id else p.coach_id end) as reports,
    (select count(*)::int from transfers t join bookings p on p.id = t.booking_id where p.coach_id = ${who} and t.kind = 'payout' and t.status <> 'sent') as payouts
  from bookings where (gamer_id = ${who} or coach_id = ${who}) and status in ('pending_payment', 'confirmed', 'in_session', 'pending_confirmation', 'disputed')`)[0]!;
export const isOpen = (o: Open) => o.asGamer + o.asCoach + o.reports + o.payouts > 0;
export const getOpen = (who: string) => db().begin((tx) => stillOpen(tx, who)) as Promise<Open>;

/** Asks for the account to be deleted. It's hidden at once, and the team does the rest. Until then they can change their mind. */
export async function askToDelete(who: string, password: unknown, ip: string): Promise<Told | 'open'> {
  if ((await getAccount(who)).hasPassword) { const { problem } = await proves(who, password, ip); if (problem) return problem; }
  return db().begin(async (tx) => {
    // Waits for a booking that is being made at this moment, so it's counted below.
    const [a] = await tx`select deletion_requested_at from accounts where id = ${who} for update`;
    if (a!.deletion_requested_at) return null;
    if (isOpen(await stillOpen(tx, who))) return 'open' as const;
    const [row] = await tx<{ at: Date }[]>`update accounts set deletion_requested_at = now() where id = ${who} returning deletion_requested_at as at`;
    await tx`delete from sessions where user_id = ${who}`;
    await putEmail(tx, `deletion_requested:${who}:${row!.at.toISOString()}`, who, 'deletion_requested', { path: '/login' });
    return null;
  }) as Promise<Told | 'open'>;
}
export const keepAccount = async (who: string) => { await db()`update accounts set deletion_requested_at = null where id = ${who}`; };
