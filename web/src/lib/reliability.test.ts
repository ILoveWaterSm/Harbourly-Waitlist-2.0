import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { booked, idOf, mails, money, row } from '../test/booked';
import { goodbye, live } from '../test/coach';
import { autoRelease, confirmSession } from './after';
import { NEW_COACH_SESSIONS } from './application';
import { getCoachDay } from './coach-dashboard';
import { getCoaches } from './coaches';
import { db } from './db';
import { compose } from './emails';
import { cancelBooking } from './manage';
import { HOUR } from './time';

beforeAll(() => { process.env.TEST_LOGIN = '1'; });
afterAll(async () => { await goodbye(); await db().end(); });
const sql = () => db(), snapking = await idOf('snapking');
const ahead = (h: number) => ({ status: 'confirmed', more: { starts_at: new Date(Math.floor(Date.now() / HOUR + h) * HOUR), ended_at: null, release_at: null } });
const at = async (id: string) => (await sql()`select new_coach_progress as n, new_coach_until is not null as dropped from coaches where id = ${id}`)[0];
const settle = (b: string, how: string) => sql()`select settle_booking(${b}, ${how})`;
const flags = async (name: string) => [...await sql()`select side, why, no_shows::int, cancelled_late::int, cancelled_in_30_days::int, warnings::int from team.flags where who = ${name}`];
const team = async (fn: string, ...a: unknown[]) => Object.values((await sql().unsafe(`select team.${fn}(${a.map((_, i) => `$${i + 1}`).join(', ')})`, a as never[]))[0]!)[0] as string;
const letters = async (who: string) => (await sql()`select kind, data from emails where account_id = ${who} order by id`).map((m) => ({ kind: m.kind as string, ...compose({ kind: m.kind, data: m.data, zone: 'Asia/Singapore', now: new Date() }) }));
/** Counts against a coach, `days` ago. */
const incident = async (who: { id: string; username: string }, kind: string, days = 0) => sql()`insert into coach_incidents (coach_id, booking_id, kind, created_at) values (${who.id}, ${await booked({ coach: who.username, status: 'cancelled' })}, ${kind}, now() - ${days} * interval '1 day')`;

describe('the New coach label', () => {
  it('drops after five sessions paid in full, once, with an email', async () => {
    const c = await live(), one = () => booked({ coach: c.username });
    await confirmSession(snapking, await one()); await settle(await booked({ coach: c.username, status: 'disputed' }), 'paid'); await settle(await booked({ coach: c.username, status: 'disputed' }), 'split'); await settle(await booked({ coach: c.username, status: 'disputed' }), 'refunded'); expect(await at(c.id)).toEqual({ n: 2, dropped: false }); expect((await getCoachDay(c.id, c.username)).progress).toBe(2);
    const late = await one(); await sql()`update bookings set release_at = now() - interval '1 second' where id = ${late}`; await autoRelease(); await settle(await one(), 'paid'); expect((await getCoaches(null, c.username))[0]!.isNew).toBe(true); await settle(await one(), 'paid'); expect(await at(c.id)).toEqual({ n: NEW_COACH_SESSIONS, dropped: true });
    expect((await getCoaches(null, c.username))[0]!.isNew).toBe(false); expect((await getCoachDay(c.id, c.username)).progress).toBeNull(); await settle(await one(), 'paid'); expect((await letters(c.id)).filter((m) => m.kind === 'new_coach_dropped')).toMatchObject([{ subject: 'Your New coach label has dropped', path: `/coaches/${c.username}` }]);
    // Once it's gone, nothing brings it back.
    const last = await booked({ coach: c.username, ...ahead(5) }); await cancelBooking(c.id, last, 'refunded'); expect(await at(c.id)).toEqual({ n: 5, dropped: true });
  });
  it('starts again from 0 after a late cancellation, not after one a day ahead, and counts right when two finish at once', async () => {
    const c = await live(), one = () => booked({ coach: c.username }); for (const b of await Promise.all([one(), one()])) await settle(b, 'paid'); await cancelBooking(c.id, await booked({ coach: c.username, ...ahead(30) }), 'refunded'); expect(await at(c.id)).toEqual({ n: 2, dropped: false }); await cancelBooking(c.id, await booked({ coach: c.username, ...ahead(20) }), 'refunded'); expect(await at(c.id)).toEqual({ n: 0, dropped: false });
    const five = []; for (let i = 0; i < 5; i++) five.push(await one()); await Promise.all(five.map((b) => settle(b, 'paid'))); expect(await at(c.id)).toEqual({ n: 5, dropped: true });
  });
});

describe('flags for the team', () => {
  it('one no-show is nothing; the second is flagged, until the team decides, and again after the next', async () => {
    const c = await live(); await incident(c, 'no_show', 40); await incident(c, 'dispute_upheld', 3); expect(await flags(c.username)).toEqual([]); await incident(c, 'cancelled_late', 2); expect(await flags(c.username)).toEqual([{ side: 'coach', why: 'keeps not showing up or cancelling late', no_shows: 1, cancelled_late: 1, cancelled_in_30_days: 1, warnings: 0 }]);
    await expect(team('warn', c.username, 'coach', ' ')).rejects.toThrow(/needs a reason/); await expect(team('warn', 'snapking', 'coach', 'x')).rejects.toThrow(/not a live coach/); await expect(team('warn', 'nobody-here', 'coach', 'x')).rejects.toThrow(/nobody called/);
    await team('warn', '@' + c.username, 'coach', 'You missed two sessions.'); expect(await flags(c.username)).toEqual([]); const m = (await letters(c.id)).at(-1)!; expect(m.subject).toBe('A warning about your coaching'); expect(m.lines![0]).toBe('From the team: “You missed two sessions.”'); await incident(c, 'cancelled'); expect(await flags(c.username)).toEqual([]); await incident(c, 'no_show'); expect(await flags(c.username)).toMatchObject([{ no_shows: 2, warnings: 1 }]);
  });
  it('three cancellations of any kind in 30 days are flagged, older ones not', async () => {
    const c = await live(); for (const d of [31, 20, 10]) await incident(c, 'cancelled', d); expect(await flags(c.username)).toEqual([]); await incident(c, 'cancelled', 1); expect(await flags(c.username)).toMatchObject([{ why: 'three or more cancellations in 30 days', cancelled_in_30_days: 3 }]); await team('nothing_needed', c.username, 'coach'); expect(await flags(c.username)).toEqual([]); expect((await letters(c.id)).map((l) => l.kind)).not.toContain('reliability_warning');
  });
  it('counts a gamer’s late cancellations and no-shows, not the ones in time', async () => {
    const g = await live(), gone = (paid: number) => booked({ gamer: g.username, status: 'cancelled', more: { cancelled_by: 'gamer', cancelled_at: new Date(), gamer_refund: 2250, coach_payout: paid } }); await gone(0); await gone(0); await gone(1980); expect(await flags(g.username)).toEqual([]);
    const b = await booked({ gamer: g.username, status: 'split' }); await sql()`insert into disputes (booking_id, filed_by, about, reason, description, status, outcome, resolved_at) values (${b}, 'coach', 'session', 'gamer_no_show', 'x', 'resolved', 'split', now())`; expect(await flags(g.username)).toEqual([{ side: 'gamer', why: expect.any(String), no_shows: 1, cancelled_late: 1, cancelled_in_30_days: 0, warnings: 0 }]);
    await team('warn', g.username, 'gamer', 'Please turn up.'); expect((await letters(g.id)).at(-1)).toMatchObject({ subject: 'A warning about your sessions', path: '/sessions' });
  });
});

describe('suspending', () => {
  it('a coach: off the site, booked sessions stay until called off, and back again', async () => {
    const c = await live(), b = await booked({ coach: c.username, ...ahead(50) }), own = await booked({ gamer: c.username, ...ahead(51) }); await sql()`insert into reschedules (booking_id, requested_by, offered, expires_at) values (${b}, 'coach', ${[new Date(Math.floor(Date.now() / HOUR + 90) * HOUR)]}, now() + interval '1 hour')`;
    expect(await team('suspend_coach', c.username, 'Third no-show.')).toMatch(/still to come: 1.*call_off/); expect(await getCoaches(null, c.username)).toEqual([]); expect((await row(b)).status).toBe('confirmed'); expect((await letters(c.id)).at(-1)!.lines![0]).toContain('Third no-show.'); await expect(team('suspend_coach', c.username, 'x')).rejects.toThrow(/not a live coach/);
    expect(await team('call_off', c.username, 'coach')).toMatch(/^1 session is/); expect(await row(b)).toMatchObject({ status: 'cancelled', cancelled_by: 'harbourly', gamer_refund: 4770, coach_payout: 0 }); expect(await money(b)).toEqual({ refund: '4770 SGD' }); expect(await mails(b)).toEqual(['booking_cancelled coach', 'booking_cancelled gamer']); expect((await sql()`select status from reschedules where booking_id = ${b}`)[0]!.status).toBe('withdrawn');
    expect((await row(own)).status).toBe('confirmed'); expect(await sql()`select 1 from coach_incidents where coach_id = ${c.id}`).toHaveLength(0); await team('lift_coach', c.username); expect(await getCoaches(null, c.username)).toHaveLength(1); expect((await letters(c.id)).at(-1)!.subject).toBe('You can coach on Harbourly again');
  });
  it('a whole account: everything ahead is refunded, holds are let go, what is over stays', async () => {
    const c = await live(), taught = await booked({ coach: c.username, ...ahead(52) }), own = await booked({ gamer: c.username, ...ahead(53) }), held = await booked({ gamer: c.username, status: 'pending_payment', more: ahead(54).more }), over = await booked({ coach: c.username }); await sql()`update payments set status = 'open' where booking_id = ${held}`;
    expect(await team('suspend_account', c.username, 'Fake proof.')).toMatch(/2 sessions are called off/); for (const b of [taught, own]) expect(await row(b)).toMatchObject({ status: 'cancelled', cancelled_by: 'harbourly' }); expect((await row(held)).status).toBe('expired'); expect((await row(over)).status).toBe('pending_confirmation'); expect(await getCoaches(null, c.username)).toEqual([]);
    await expect(team('suspend_account', c.username, 'x')).rejects.toThrow(/already/); await team('lift_account', c.username); expect(await getCoaches(null, c.username)).toHaveLength(1); await expect(team('lift_account', c.username)).rejects.toThrow(/not suspended/);
    await team('suspend_account', c.username, 'Again.'); await team('suspend_account', c.username, 'Scamming.', true); await expect(team('suspend_account', c.username, 'x', true)).rejects.toThrow(/already/); await expect(team('lift_account', c.username)).rejects.toThrow(/for good/); expect((await sql()`select status from coaches where id = ${c.id}`)[0]!.status).toBe('banned'); expect((await letters(c.id)).slice(-4).map((l) => l.kind)).toEqual(['account_suspended', 'account_restored', 'account_suspended', 'account_closed']);
  });
  it('changes nothing if the reason is missing', async () => { const c = await live(), b = await booked({ coach: c.username, ...ahead(55) }); await expect(team('suspend_account', c.username, '')).rejects.toThrow(/reason/); await expect(team('suspend_coach', c.username, null)).rejects.toThrow(/reason/); expect((await row(b)).status).toBe('confirmed'); expect(await getCoaches(null, c.username)).toHaveLength(1); });
  it('says the same to both, without saying why', async () => { const b = await booked({ ...ahead(56) }); await team('call_off', 'snapking', 'gamer'); const { sendEmails } = await import('./mailer'); await sendEmails(1000); const said = (await sql()`select plain from standin.emails where key like ${'booking_cancelled:' + b + '%'}`).map((m) => m.plain).join(); expect(said.match(/The Harbourly team cancelled it/g)).toHaveLength(2); expect(said).toContain('S$47.70'); expect(said).not.toMatch(/suspend/); });
});
