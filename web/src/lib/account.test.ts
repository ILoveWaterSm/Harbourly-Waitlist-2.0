import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { booked } from '../test/booked';
import { goodbye, live, newcomer } from '../test/coach';
import { askForEmail, askToDelete, changePassword, finishEmail, getAccount, getOpen, isOpen, keepAccount, masked, rememberPhone, saveHome, saveNames, savePhone } from './account';
import { startApplication } from './apply';
import { getCoaches } from './coaches';
import { db } from './db';
import { sendEmails } from './mailer';
import { nextStep } from './viewer';

beforeAll(() => { process.env.TEST_LOGIN = '1'; });
afterAll(async () => { await goodbye(); await db().end(); });
const sql = () => db(), PASSWORD = 'three quiet harbours', ip = () => `10.9.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
/** Someone with a password, who isn't a coach. */
async function someone() { const p = await newcomer(); await sql()`update auth.users set encrypted_password = crypt(${PASSWORD}, gen_salt('bf', 6)) where id = ${p.id}`; return p; }
const names = (username: string) => ({ first: ' Mei  Lin ', last: 'Tan', username }), fresh = () => `n${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`;
const links = async (who: string) => (await sql()`select data->>'path' as path from emails where account_id = ${who} and kind = 'confirm_email' order by id desc limit 1`)[0]?.path?.split('token=')[1] as string;
const sent = async (to: string) => (await sql()`select subject, plain from standin.emails where recipient = ${to} order by sent_at`).map((m) => m.subject as string);

describe('name and username', () => {
  it('are tidied and saved; a taken, reserved or odd one is refused', async () => {
    const a = await someone(), b = await someone(), name = fresh(); expect(await saveNames(a.id, names('@' + name.toUpperCase()))).toBeNull(); expect(await getAccount(a.id)).toMatchObject({ first: 'Mei Lin', username: name });
    expect(await saveNames(b.id, names(name))).toEqual({ fields: { username: expect.stringMatching(/taken/) } }); expect(await saveNames(b.id, names('harbourly.team'))).toMatchObject({ fields: { username: expect.any(String) } }); expect(await saveNames(b.id, { first: '', last: '<b>', username: 'x' })).toMatchObject({ fields: { first: expect.any(String), last: expect.any(String), username: expect.any(String) } });
    const want = fresh(), both = await Promise.all([saveNames(a.id, names(want)), saveNames(b.id, names(want))]); expect(both.filter((r) => r === null)).toHaveLength(1);
  });
  it('the username can change three times a month; the name as often as they like', async () => { const a = await someone(); for (let i = 0; i < 3; i++) expect(await saveNames(a.id, names(fresh()))).toBeNull(); expect(await saveNames(a.id, names(fresh()))).toMatchObject({ fields: { username: expect.stringMatching(/several times/) } }); expect(await saveNames(a.id, { ...names((await getAccount(a.id)).username), first: 'May' })).toBeNull(); });
});

describe('email', () => {
  it('needs the password, stays the same until the new address is proven, and tells the old one', async () => {
    const a = await someone(), old = (await getAccount(a.id)).email, to = `${fresh()}@example.com`; expect(await askForEmail(a.id, to, 'wrong password', ip())).toMatchObject({ fields: { current: expect.any(String) } }); expect(await askForEmail(a.id, 'nope', PASSWORD, ip())).toMatchObject({ fields: { email: expect.any(String) } }); expect(await askForEmail(a.id, old.toUpperCase(), PASSWORD, ip())).toMatchObject({ fields: { email: expect.stringMatching(/have now/) } });
    expect(await askForEmail(a.id, to, PASSWORD, ip())).toBeNull(); expect((await getAccount(a.id)).email).toBe(old); const token = await links(a.id); await sendEmails(1000); expect(await sent(to)).toEqual(['Confirm your new email']); expect(await sent(old)).toEqual([]); expect(await links(a.id)).toBeUndefined();
    const b = await someone(); expect(await finishEmail(b.id, token, ip())).toBe('gone'); const twice = await Promise.all([finishEmail(a.id, token, ip()), finishEmail(a.id, token, ip())]); expect(twice.sort()).toEqual(['done', 'gone']); expect((await getAccount(a.id)).email).toBe(to);
    await sendEmails(1000); expect(await sent(old)).toEqual(['Your email was changed']); const [m] = await sql()`select plain from standin.emails where recipient = ${old}`; expect(m!.plain).toContain(masked(to)); expect(m!.plain).not.toContain(to); expect(await sql()`select 1 from emails where account_id = ${a.id} and recipient is not null`).toHaveLength(0);
  });
  it('says the same for an address that has an account, and changes nothing; one taken meanwhile is refused; an old link is useless', async () => {
    const a = await someone(), b = await someone(), theirs = (await getAccount(b.id)).email; expect(await askForEmail(a.id, theirs, PASSWORD, ip())).toBeNull(); expect(await links(a.id)).toBeUndefined(); await sendEmails(1000); expect(await sent(theirs)).toEqual(['This email already has an account']);
    const to = `${fresh()}@example.com`; await askForEmail(a.id, to, PASSWORD, ip()); const first = await links(a.id); await sql()`insert into auth.users (email, email_confirmed_at) values (${to}, now())`; expect(await finishEmail(a.id, first, ip())).toBe('taken'); const again = `${fresh()}@example.com`; await askForEmail(a.id, again, PASSWORD, ip()); const second = await links(a.id); await askForEmail(a.id, `${fresh()}@example.com`, PASSWORD, ip()); expect(await finishEmail(a.id, second, ip())).toBe('gone'); await sql()`delete from auth.users where email = ${to}`;
    const late = await links(a.id); await sql()`update auth_links set expires_at = now() where user_id = ${a.id}`; expect(await finishEmail(a.id, late, ip())).toBe('gone');
  });
});

describe('password and phone', () => {
  it('a new password needs the old one, and has to be good and different', async () => {
    const a = await someone(), go = (now: string, next: string) => changePassword(a.id, now, next, ip()); expect(await go('nope nope nope', 'short')).toMatchObject({ fields: { current: expect.any(String), password: expect.stringMatching(/too short/) } }); expect(await go(PASSWORD, PASSWORD)).toMatchObject({ fields: { password: expect.stringMatching(/have now/) } });
    expect(await go(PASSWORD, 'four loud harbours')).toBeNull(); expect(await go(PASSWORD, 'five calm harbours')).toMatchObject({ fields: { current: expect.any(String) } }); await sendEmails(1000); const [m] = await sql()`select plain from standin.emails where recipient = ${(await getAccount(a.id)).email}`; expect(m!.plain).toContain('on your other devices');
  });
  it('stops guessing after a few tries', async () => { const a = await someone(), at = ip(); let last; for (let i = 0; i < 7; i++) last = await changePassword(a.id, 'wrong wrong wrong', 'four loud harbours', at); expect(last).toEqual({ error: expect.stringMatching(/Too many/) }); });
  it('a phone is only saved if a code went to it', async () => { const a = await someone(); await rememberPhone(a.id, '+6591112222'); await savePhone(a.id, '+6593334444'); expect((await getAccount(a.id)).phone).not.toBe('+6593334444'); await savePhone(a.id, '+6591112222'); expect((await getAccount(a.id)).phone).toBe('+6591112222'); });
});

describe('where they are', () => {
  const PH = { country: 'PH', zone: 'Asia/Manila', currency: 'USD' };
  it('a gamer can change everything, to things that exist', async () => { const a = await someone(); expect(await saveHome(a.id, PH)).toBeNull(); expect(await getAccount(a.id)).toMatchObject({ country: 'PH', countryName: 'Philippines', zone: 'Asia/Manila', currency: 'USD', fixed: false }); expect(await saveHome(a.id, { ...PH, zone: 'Mars/Base' })).toMatchObject({ fields: { zone: expect.any(String) } }); expect(await saveHome(a.id, { ...PH, country: 'US' })).toMatchObject({ fields: { country: expect.any(String) } }); expect(await saveHome(a.id, { ...PH, currency: 'EUR' })).toMatchObject({ fields: { currency: expect.any(String) } }); });
  it('a coach is priced in their country’s currency, can’t move where coaching isn’t open, and only changes zone once paid', async () => {
    const a = await someone(); await saveHome(a.id, { ...PH, country: 'SG' }); await startApplication(a.id); expect(await getAccount(a.id)).toMatchObject({ currency: 'SGD', coach: 'draft', fixed: false }); expect(await saveHome(a.id, { country: 'TH', zone: 'Asia/Bangkok', currency: 'THB' })).toMatchObject({ fields: { country: expect.stringMatching(/Thailand/) } }); expect(await saveHome(a.id, PH)).toBeNull(); expect((await getAccount(a.id)).currency).toBe('PHP');
    const c = await live(); expect((await getAccount(c.id)).fixed).toBe(true); expect(await saveHome(c.id, PH)).toBeNull(); expect(await getAccount(c.id)).toMatchObject({ country: 'SG', currency: 'SGD', zone: 'Asia/Manila' });
  });
});

describe('deleting', () => {
  it('waits for sessions, reports and payouts to end', async () => {
    const g = await someone(), c = await live(), can = async (who: string) => !isOpen(await getOpen(who)); expect(await can(g.id)).toBe(true);
    for (const status of ['pending_payment', 'confirmed', 'in_session', 'pending_confirmation', 'disputed']) { const b = await booked({ coach: c.username, gamer: g.username, status }); expect(await can(g.id), status).toBe(false); expect(await can(c.id), status).toBe(false); expect(await askToDelete(g.id, PASSWORD, ip())).toBe('open'); await sql()`delete from payments where booking_id = ${b}`; await sql()`delete from taken_hours where booking_id = ${b}`; await sql()`delete from bookings where id = ${b}`; }
    const b = await booked({ coach: c.username, gamer: g.username, status: 'completed' }); expect(await can(g.id)).toBe(true); const [p] = await sql()`select id from payments where booking_id = ${b}`; await sql()`insert into transfers (booking_id, payment_id, kind, amount, currency) values (${b}, ${p!.id}, 'payout', 3960, 'SGD')`; expect(await getOpen(c.id)).toMatchObject({ payouts: 1 }); await sql()`update transfers set status = 'sent' where booking_id = ${b}`; expect(await can(c.id)).toBe(true);
    await sql()`insert into disputes (booking_id, filed_by, about, reason, description) values (${b}, 'gamer', 'payment', 'wrong_amount', 'x')`; expect(await getOpen(g.id)).toMatchObject({ reports: 1 }); expect(await can(c.id)).toBe(true);
  });
  it('needs the password, hides them at once, asks the team, and can be taken back', async () => {
    const c = await live(); await sql()`update auth.users set encrypted_password = crypt(${PASSWORD}, gen_salt('bf', 6)) where id = ${c.id}`; await sql()`insert into sessions values (${'t' + c.id}, ${c.id}, now(), now() + interval '1 day')`; expect(await askToDelete(c.id, '', ip())).toMatchObject({ fields: { current: expect.any(String) } }); expect(await askToDelete(c.id, PASSWORD, ip())).toBeNull(); expect(await askToDelete(c.id, PASSWORD, ip())).toBeNull();
    expect(await getCoaches(null, c.username)).toEqual([]); expect(await sql()`select 1 from sessions where user_id = ${c.id}`).toHaveLength(0); expect(await sql()`select coach_status from team.deletions where who = ${c.username}`).toEqual([{ coach_status: 'live' }]); expect(await nextStep(c.id, '/sessions')).toMatch(/^\/closing/); expect((await sql()`select 1 from emails where account_id = ${c.id} and kind = 'deletion_requested'`)).toHaveLength(1);
    await keepAccount(c.id); expect(await getCoaches(null, c.username)).toHaveLength(1); expect(await nextStep(c.id, '/sessions')).toBe('/sessions'); expect(await sql()`select 1 from team.deletions where who = ${c.username}`).toHaveLength(0);
  });
});
