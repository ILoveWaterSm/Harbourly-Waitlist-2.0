import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import Stripe from 'stripe';
import { POST } from '@/app/api/jobs/route';
import { pretend } from '../test/provider';
import { takeMessage } from './bookings';
import { getCoaches, getHours } from './coaches';
import { db, readAs } from './db';
import { compose, layout } from './emails';
import { runJobs, writeReminders } from './jobs';
import { endSessions } from './live';
import { sendEmails } from './mailer';
import { answerMove, askToMove, cancelBooking, expireMoves, keepTime, withdrawMove } from './manage';
import { sendRefunds } from './transfers';
import { email, resendEmail } from './services/email';
import { standInEmail } from './services/email.standin';
import { stripePayments } from './services/stripe';
import { xenditPayments } from './services/xendit';
import { getSession, listSessions } from './sessions';
import { canOffer, freeTimes, HOUR, MINUTE } from './time';

beforeAll(() => { process.env.TEST_LOGIN = '1'; });
afterEach(() => vi.unstubAllEnvs());
afterAll(() => db().end());

const sql = () => db(), idOf = async (u: string) => (await sql()`select id from accounts where username = ${u}`)[0]!.id as string;
const [snapking, mossy, vexa, kairo] = await Promise.all(['snapking', 'mossy', 'vexa', 'kairo.gg'].map(idOf)) as [string, string, string, string];
beforeEach(async () => { await sql()`delete from emails`; await sql()`delete from standin.emails`; });

/** The coach's free times far enough ahead to offer, latest first. */
const free = async (coach = vexa) => {
  const [c] = await sql()`select username, time_zone as zone from accounts where id = ${coach}`, h = (await getHours(null, [coach])).get(coach)!;
  return freeTimes(h.weekly, c!.zone, h.taken).filter((t) => canOffer(new Date(), t)).reverse();
};
/** The next free start of an hour from `ms` on, or the one before it. */
const near = (ms: number) => new Date(Math.floor((Date.now() + ms) / HOUR) * HOUR);
/** A paid booking. Clears whatever else the coach has at that hour. */
async function booked(at?: Date, { coach = vexa, gamer = snapking, price = 4500, fee = 270, currency = 'SGD', game = 'valorant', rate = 0.12 } = {}) {
  const start = at ?? (await free(coach))[0]!;
  await sql()`delete from taken_hours where coach_id = ${coach} and starts_at = ${start}`;
  const [b] = await sql()`insert into bookings (coach_id, gamer_id, game_id, starts_at, status, currency, price, platform_fee, commission_rate, hold_expires_at, confirmed_at)
    values (${coach}, ${gamer}, ${game}, ${start}, 'confirmed', ${currency}, ${price}, ${fee}, ${rate}, now(), now() - interval '3 days') returning id`;
  await sql()`insert into payments (booking_id, provider, provider_ref, provider_charge, status, amount, currency, paid_at) values (${b!.id}, 'test', ${'ref_' + b!.id}, ${'ch_' + b!.id}, 'paid', ${price + fee}, ${currency}, now())`;
  return b!.id as string;
}
const KAIRO = { get coach() { return kairo; }, price: 185000, fee: 11100, currency: 'PHP', game: 'mobile-legends' };
const row = async (id: string) => (await sql()`select * from bookings where id = ${id}`)[0]!;
const money = async (id: string) => Object.fromEntries((await sql()`select kind, amount, currency from transfers where booking_id = ${id}`).map((t) => [t.kind, `${t.amount} ${t.currency}`]));
const mails = async (id: string) => (await sql()`select kind, data->>'as' as "as" from emails where data->>'booking' = ${id} order by kind, data->>'as'`).map((m) => `${m.kind} ${m.as}`);
const held = async (id: string, reason = 'offer') => (await sql()`select starts_at from taken_hours where booking_id = ${id} and reason = ${reason} order by starts_at`).map((t) => t.starts_at.getTime());
const request = async (id: string) => (await sql()`select * from reschedules where booking_id = ${id} order by created_at desc limit 1`)[0]!;
/** Puts a booking's start where a rule needs it, whatever the clock says. The database keeps starts on the hour, so the limits themselves are tested in rules.test.ts. */
const SOON = () => near(HOUR), LATER = () => near(5 * HOUR);

describe('cancelling refunds the exact amount in DECISIONS.md', () => {
  it('an hour or more before: everything, to the last cent', async () => {
    for (const [make, total] of [[{}, '4770 SGD'], [KAIRO, '196100 PHP']] as const) {
      const id = await booked(LATER(), make); expect(await cancelBooking(snapking, id, 'refunded')).toBe('done');
      expect(await row(id)).toMatchObject({ status: 'cancelled', cancelled_by: 'gamer', coach_payout: 0 });
      expect(await money(id)).toEqual({ refund: total }); expect(await mails(id)).toEqual(['booking_cancelled coach', 'booking_cancelled gamer']);
      expect(await held(id, 'booking')).toEqual([]);          // the hour is free again
      expect(await sql()`select 1 from coach_incidents where booking_id = ${id}`).toHaveLength(0);
    }
  });
  it('inside the last hour: half the price back, half to the coach less commission, and the fee is kept', async () => {
    for (const [make, refund, payout] of [[{}, '2250 SGD', '1980 SGD'], [KAIRO, '92500 PHP', '81400 PHP']] as const) {
      const id = await booked(SOON(), make); expect(await cancelBooking(snapking, id, 'split')).toBe('done');
      expect(await money(id)).toEqual({ refund, payout });
      expect(await row(id)).toMatchObject({ gamer_refund: parseInt(refund), coach_payout: parseInt(payout) });
    }
  });
  it('the last hour starting while they decide shows the new amount first', async () => {
    const id = await booked(SOON()); expect(await cancelBooking(snapking, id, 'refunded')).toBe('changed');
    expect((await row(id)).status).toBe('confirmed'); expect(await money(id)).toEqual({});
  });
  it('the coach cancelling always refunds everything, and is counted; under 24 hours like a no-show', async () => {
    const [old] = await sql()`select new_coach_until, new_coach_progress from coaches where id = ${vexa}`;
    await sql()`update coaches set new_coach_until = null, new_coach_progress = 3 where id = ${vexa}`;
    const kinds = async (id: string) => (await sql()`select kind from coach_incidents where booking_id = ${id}`).map((r) => r.kind), progress = async () => (await sql()`select new_coach_progress as n from coaches where id = ${vexa}`)[0]!.n;
    const far = await booked(near(50 * HOUR)); expect(await cancelBooking(vexa, far, 'refunded')).toBe('done');
    expect(await money(far)).toEqual({ refund: '4770 SGD' }); expect(await kinds(far)).toEqual(['cancelled']); expect(await progress()).toBe(3);
    const late = await booked(SOON()); expect(await cancelBooking(vexa, late, 'refunded')).toBe('done');
    expect(await money(late)).toEqual({ refund: '4770 SGD' }); expect(await kinds(late)).toEqual(['cancelled_late']); expect(await progress()).toBe(0);
    expect(await mails(late)).toEqual(['booking_cancelled coach', 'booking_cancelled gamer', 'new_coach_reset coach']);
    await sql()`update coaches set ${sql()(old!)} where id = ${vexa}`;
  });
  it('after declining the coach’s request: everything, even in the last hour, until they keep the time', async () => {
    const ask = async (id: string) => { const [r] = await sql()`insert into reschedules (booking_id, requested_by, offered, status, expires_at, answered_at) values (${id}, 'coach', ${[near(99 * HOUR)]}, 'declined', now(), now()) returning id`; return r!.id as string; };
    const id = await booked(SOON()); await ask(id); expect(await cancelBooking(snapking, id, 'refunded')).toBe('done'); expect(await money(id)).toEqual({ refund: '4770 SGD' });
    const kept = await booked(SOON()), r = await ask(kept); await keepTime(mossy, kept, r); await keepTime(vexa, kept, r);
    expect((await getSession(snapking, 'gamer', kept))!.request!.kept).toBe(false);
    await keepTime(snapking, kept, r); expect(await cancelBooking(snapking, kept, 'refunded')).toBe('changed'); expect(await cancelBooking(snapking, kept, 'split')).toBe('done');
  });
  it('happens once, however many press it, and only for the two people in it, before the start', async () => {
    const id = await booked(LATER());
    expect(await cancelBooking(mossy, id, 'refunded')).toBe('gone');
    const all = await Promise.all([cancelBooking(snapking, id, 'refunded'), cancelBooking(vexa, id, 'refunded'), cancelBooking(snapking, id, 'refunded')]);
    expect(all.sort()).toEqual(['done', 'gone', 'gone']); expect(await sql()`select 1 from transfers where booking_id = ${id}`).toHaveLength(1);
    const begun = await booked(near(0)); expect(await cancelBooking(snapking, begun, 'split')).toBe('gone'); expect(await cancelBooking(vexa, begun, 'refunded')).toBe('gone');
  });
  it('the coach never sees the gamer’s money', async () => {
    const id = await booked(LATER()); await cancelBooking(snapking, id, 'refunded');
    expect(await getSession(vexa, 'coach', id)).toMatchObject({ name: 'snapking', price: 4500, payout: 0, refund: null, total: null, fee: null, payment: null });
    expect(await getSession(snapking, 'gamer', id)).toMatchObject({ refund: 4770, refundedAt: null, total: 4770 });
    await expect(readAs(vexa, (tx) => tx`select gamer_refund from bookings`)).rejects.toThrow(/permission denied/);
    expect(await getSession(vexa, 'gamer', id)).toBeNull(); expect(await getSession(snapking, 'coach', id)).toBeNull(); expect(await getSession(mossy, 'gamer', id)).toBeNull(); expect(await getSession(snapking, 'gamer', 'x')).toBeNull();
  });
});

describe('moving a session', () => {
  it('either can ask, the times are held, and picking one moves it', async () => {
    for (const [who, other] of [[snapking, vexa], [vexa, snapking]] as const) {
      const id = await booked(), from = (await row(id)).starts_at, times = (await free()).slice(0, 3);
      expect(await askToMove(who, id, times)).toBe('done');
      expect(await held(id)).toEqual(times.map((t) => t.getTime()).sort()); expect(await mails(id)).toEqual([`move_requested ${other === vexa ? 'coach' : 'gamer'}`]);
      expect((await free()).some((t) => times.some((x) => +x === +t))).toBe(false);   // nobody else is offered them
      const r = await request(id);
      expect(await answerMove(who, id, r.id, times[1]!)).toBe('gone');               // not their own request
      expect(await answerMove(other, id, r.id, near(999 * HOUR))).toBe('gone');       // not a time that was offered
      expect(await answerMove(other, id, r.id, times[1]!)).toBe('done');
      expect(await row(id)).toMatchObject({ starts_at: times[1], moved_from: from, status: 'confirmed' });
      expect(await held(id)).toEqual([]); expect(await held(id, 'booking')).toEqual([+times[1]!]);
      expect(await askToMove(who, id, [(await free())[0]!])).toBe('closed');          // once per booking
      expect(await mails(id)).toEqual(['move_accepted coach', 'move_accepted gamer', `move_requested ${other === vexa ? 'coach' : 'gamer'}`]);
    }
  });
  it('declining, withdrawing and cancelling give the times back', async () => {
    const id = await booked(), start = (await row(id)).starts_at, ask = async (who: string) => { expect(await askToMove(who, id, (await free()).slice(0, 2))).toBe('done'); return (await request(id)).id as string; };
    expect(await answerMove(vexa, id, await ask(snapking), null)).toBe('done'); expect(await request(id)).toMatchObject({ status: 'declined' }); expect(await held(id)).toEqual([]);
    const second = await ask(snapking); expect(await withdrawMove(vexa, id, second)).toBe(false); expect(await withdrawMove(snapking, id, second)).toBe(true); expect(await held(id)).toEqual([]);
    expect(await answerMove(vexa, id, second, null)).toBe('gone');
    await ask(vexa); expect(await askToMove(snapking, id, (await free()).slice(0, 1))).toBe('closed');     // one request at a time
    expect((await row(id)).starts_at).toEqual(start);
    expect(await cancelBooking(snapking, id, 'refunded')).toBe('done'); expect(await held(id)).toEqual([]); expect(await request(id)).toMatchObject({ status: 'withdrawn' });
  });
  it('a request nobody answers runs out, once, and the time stands', async () => {
    const id = await booked(), start = (await row(id)).starts_at; await askToMove(snapking, id, (await free()).slice(0, 1));
    const r = await request(id); expect(r.expires_at.getTime() - Date.now()).toBeLessThanOrEqual(48 * HOUR); expect(r.expires_at.getTime() - Date.now()).toBeGreaterThan(47 * HOUR);
    await expireMoves(); expect((await request(id)).status).toBe('open');
    await sql()`update reschedules set expires_at = now() - interval '1 second' where id = ${r.id}`;
    expect((await getSession(vexa, 'coach', id))!.request!.status).toBe('expired'); expect(await answerMove(vexa, id, r.id, r.offered[0])).toBe('gone');
    await Promise.all([expireMoves(), expireMoves()]);
    expect(await request(id)).toMatchObject({ status: 'expired' }); expect(await held(id)).toEqual([]); expect((await row(id)).starts_at).toEqual(start); expect(await mails(id)).toContain('move_expired gamer');
  });
  it('refuses times that are taken, too close, off the calendar or too many, and sessions under 24 hours away', async () => {
    const id = await booked(), other = await booked(), taken = (await row(other)).starts_at, ok = await free();
    for (const bad of [taken, near(5 * HOUR), new Date(+ok[0]! + MINUTE), near(29 * 24 * HOUR)]) expect(await askToMove(snapking, id, [ok[1]!, bad])).toBe('taken');
    expect(await askToMove(snapking, id, ok.slice(0, 4))).toBe('count'); expect(await askToMove(snapking, id, [])).toBe('count'); expect(await askToMove(mossy, id, ok.slice(0, 1))).toBe('gone');
    expect(await held(id)).toEqual([]);
    const soon = await booked(LATER()); expect(await askToMove(snapking, soon, ok.slice(0, 1))).toBe('closed');
  });
  it('two people after the same hour: one gets it', async () => {
    const [a, b] = [await booked(), await booked(undefined, { gamer: mossy })], [t] = await free();
    expect((await Promise.all([askToMove(snapking, a, [t!]), askToMove(mossy, b, [t!])])).sort()).toEqual(['done', 'taken']);
  });
  it('a time that has come too close can’t be picked', async () => {
    const id = await booked(), close = near(2 * HOUR); await sql()`insert into reschedules (booking_id, requested_by, offered, expires_at) values (${id}, 'coach', ${[close]}, now() + interval '1 hour')`;
    expect(await answerMove(snapking, id, (await request(id)).id, close)).toBe('late');
  });
});

describe('sending refunds', () => {
  const cancelled = async () => { const id = await booked(LATER()); await cancelBooking(snapking, id, 'refunded'); return id; };
  const transfer = async (id: string, kind = 'refund') => (await sql()`select * from transfers where booking_id = ${id} and kind = ${kind}`)[0]!;
  const again = (id: string) => sql()`update transfers set next_try_at = now() where booking_id = ${id}`;
  const provider = (id: string, state: string) => sql()`insert into standin.refunds (id, charge, amount, currency, state) select id, 'x', amount, currency, ${state} from transfers where booking_id = ${id} on conflict (id) do update set state = excluded.state`;
  it('sends each once, in full, and leaves payouts for later', async () => {
    const id = await cancelled(), split = await booked(SOON()); await cancelBooking(snapking, split, 'split');
    await Promise.all([sendRefunds(), sendRefunds(), sendRefunds()]);
    expect(await transfer(id)).toMatchObject({ status: 'sent', amount: 4770 }); expect(await transfer(split)).toMatchObject({ status: 'sent', amount: 2250 }); expect(await transfer(split, 'payout')).toMatchObject({ status: 'pending', attempts: 0 });
    expect(await sql()`select amount, currency, charge from standin.refunds where id = ${(await transfer(id)).id}`).toEqual([{ amount: 4770, currency: 'SGD', charge: 'ch_' + id }]);
    expect((await getSession(snapking, 'gamer', id))!.refundedAt).toBeInstanceOf(Date);
  });
  it('waits, tries again, and gives up only for a person to look', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {}), id = await cancelled();
    await provider(id, 'down'); await sendRefunds();
    let t = await transfer(id); expect(t).toMatchObject({ status: 'pending', attempts: 1 }); expect(+t.next_try_at).toBeGreaterThan(Date.now()); expect(t.last_error).toBeTruthy();
    await sendRefunds(); expect((await transfer(id)).attempts).toBe(1);                 // not yet
    await provider(id, 'waiting'); await again(id); await sendRefunds(); t = await transfer(id); expect(t).toMatchObject({ status: 'pending', attempts: 0 }); expect(+t.next_try_at).toBeGreaterThan(Date.now() + 50 * MINUTE);
    await provider(id, 'sent'); await again(id); await sendRefunds(); expect((await transfer(id)).status).toBe('sent');
    const bad = await cancelled(); await provider(bad, 'failed'); await sendRefunds(); expect((await transfer(bad)).status).toBe('failed');
    const down = await cancelled(); await provider(down, 'down'); await sql()`update transfers set attempts = 11 where booking_id = ${down}`; await sendRefunds(); expect((await transfer(down)).status).toBe('failed');
    quiet.mockRestore();
  });
  it('a provider that says later it couldn’t send it is heard', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {}), id = await cancelled(); await sendRefunds();
    const t = await transfer(id); await takeMessage('test', { id: 'rf_' + id, about: 'refund_failed', payment: t.payment_id, ref: t.provider_ref, charge: null, amount: 4770, currency: 'SGD' });
    expect((await transfer(id)).status).toBe('failed'); expect((await getSession(snapking, 'gamer', id))!.refundedAt).toBeNull(); quiet.mockRestore();
  });
});

describe('the timed job', () => {
  const kinds = (id: string) => mails(id);
  it('ends a session after its hour, and asks the gamer once', async () => {
    const over = await booked(near(-HOUR)), on = await booked(near(0));
    await Promise.all([endSessions(), endSessions()]);
    const b = await row(over); expect(b.status).toBe('pending_confirmation'); expect(+b.release_at - +b.starts_at).toBe(73 * HOUR); expect(await kinds(over)).toEqual(['session_ended gamer']);
    expect((await row(on)).status).toBe('confirmed');
    await writeReminders(); expect(await kinds(over)).toEqual(['session_ended gamer']);
    await sql()`update bookings set release_at = now() + interval '23 hours' where id = ${over}`; await writeReminders(); await writeReminders(); expect(await kinds(over)).toEqual(['confirm_soon gamer', 'session_ended gamer']);
  });
  it('reminds both a day and an hour before, once, and only if it was booked by then', async () => {
    const day = await booked(near(24 * HOUR)), hour = await booked(SOON()), far = await booked(near(26 * HOUR)), late = await booked(near(6 * HOUR));
    await sql()`update bookings set confirmed_at = now() where id = ${late}`;
    await writeReminders(); await writeReminders();
    expect(await kinds(day)).toEqual(['reminder_day coach', 'reminder_day gamer']); expect(await kinds(hour)).toEqual(['reminder_hour coach', 'reminder_hour gamer']); expect(await kinds(far)).toEqual([]); expect(await kinds(late)).toEqual([]);
  });
  it('a moved session is reminded about again for its new time', async () => {
    const id = await booked(near(24 * HOUR)); await writeReminders();
    await sql()`insert into reschedules (booking_id, requested_by, offered, status, accepted_time, expires_at, answered_at) values (${id}, 'gamer', ${[near(23 * HOUR)]}, 'accepted', ${near(23 * HOUR)}, now(), now() - interval '2 days')`;
    await sql()`delete from taken_hours where coach_id = ${vexa} and starts_at = ${near(23 * HOUR)}`;
    await sql()`update bookings set moved_from = starts_at, starts_at = ${near(23 * HOUR)} where id = ${id}`; await writeReminders(); expect(await kinds(id)).toHaveLength(4);
  });
  it('one part failing doesn’t stop the others', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {}), id = await booked(near(-HOUR));
    await sql()`alter table reschedules rename to away`;
    try { expect(await runJobs()).toEqual(expect.arrayContaining(['expireMoves'])); } finally { await sql()`alter table away rename to reschedules`; quiet.mockRestore(); }
    expect((await row(id)).status).toBe('pending_confirmation'); expect(await runJobs()).toEqual([]);
  });
  it('needs its secret on the live site', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {}), call = async (auth?: string) => (await POST(new Request('http://x/api/jobs', { method: 'POST', headers: auth ? { authorization: auth } : {} }))).status;
    vi.stubEnv('VERCEL_ENV', 'production'); expect(await call()).toBe(500);
    vi.unstubAllEnvs(); vi.stubEnv('JOBS_SECRET', 'a-secret'); expect(await call()).toBe(401); expect(await call('Bearer wrong')).toBe(401); expect(await call('Bearer a-secret')).toBe(200); quiet.mockRestore();
  });
});

describe('emails', () => {
  const sent = async (key = '') => sql()`select * from standin.emails where key like ${key + '%'} order by sent_at`;
  it('go out once, with the right words, zone and link', async () => {
    const id = await booked(SOON()); await cancelBooking(snapking, id, 'split'); await Promise.all([sendEmails(), sendEmails()]);
    const all = await sent('booking_cancelled:' + id); expect(all).toHaveLength(2);
    const to = (u: string) => all.find((m) => m.recipient === `${u}@example.com`)!;
    expect(to('snapking')).toMatchObject({ subject: 'You cancelled your session with Vexa' }); expect(to('snapking').plain).toContain('Refund: S$22.50'); expect(to('snapking').plain).toContain(`/sessions/${id}`);
    expect(to('vexa')).toMatchObject({ subject: 'snapking cancelled your session' }); expect(to('vexa').plain).toContain('Your payout: S$19.80'); expect(to('vexa').plain).toContain(`/coach/sessions/${id}`); expect(to('vexa').plain).not.toMatch(/22\.50|47\.70/);
    await sendEmails(); expect(await sent('booking_cancelled:' + id)).toHaveLength(2);
  });
  it('a full refund never tells the coach the total', async () => {
    const id = await booked(LATER()); await cancelBooking(vexa, id, 'refunded'); await sendEmails();
    const [coach] = (await sent('booking_cancelled:' + id)).filter((m) => m.recipient === 'vexa@example.com'); expect(coach!.plain).not.toContain('47.70'); expect(coach!.plain).toContain('refunded in full');
  });
  it('one that no longer makes sense isn’t sent', async () => {
    const id = await booked(SOON()); await writeReminders(); await cancelBooking(vexa, id, 'refunded'); await sendEmails();
    expect(await sent('reminder_hour:' + id)).toHaveLength(0); expect(await sql()`select skipped from emails where dedupe_key like ${'reminder_hour:' + id + '%'}`).toEqual([{ skipped: true }, { skipped: true }]);
  });
  it('one that can’t be delivered is tried again later, holds up no other, and stops in the end', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {}), [u] = await sql()`insert into auth.users (email) values (${'bounce' + Math.random() + '@example.com'}) returning id`;
    await sql()`insert into emails (dedupe_key, account_id, kind) values ('b1', ${u!.id}, 'password_changed'), ('b2', ${snapking}, 'password_changed')`;
    await sendEmails(); expect(await sent('b')).toHaveLength(1); const [b] = await sql()`select * from emails where dedupe_key = 'b1'`; expect(b).toMatchObject({ sent_at: null, attempts: 1 }); expect(+b!.send_after).toBeGreaterThan(Date.now());
    await sql()`update emails set attempts = 10, send_after = now() where dedupe_key = 'b1'`; await sendEmails(); expect((await sql()`select attempts from emails where dedupe_key = 'b1'`)[0]!.attempts).toBe(10); quiet.mockRestore();
  });
  it('a link that works like a key is wiped once sent', async () => {
    await sql()`insert into emails (dedupe_key, account_id, kind, data) values ('k', ${snapking}, 'reset_password', '{"path": "/reset-password?token=abc"}')`; await sendEmails();
    expect((await sent('k'))[0]!.plain).toContain('/reset-password?token=abc'); expect((await sql()`select data from emails where dedupe_key = 'k'`)[0]!.data).toEqual({});
  });
  it('names can’t put anything into the page', () => {
    const { html } = layout(compose({ kind: 'password_changed', data: {}, zone: 'Asia/Singapore', now: new Date() })!, 'https://x'); expect(html).toContain('https://x/forgot-password');
    expect(layout({ subject: '<script>"', lines: ['<b>'], facts: [['<i>', '&']] }, 'https://x').html).not.toMatch(/<script>|<b>|<i>/);
  });
  it('the stand-in never runs on the live site', () => { vi.stubEnv('VERCEL_ENV', 'production'); expect(standInEmail).toThrow(); expect(email).toThrow(); });
});

it('lists: each side sees its own, soonest first, twenty past at a time', async () => {
  const id = await booked(SOON()), mine = await listSessions(snapking, 'gamer', 20), coach = await listSessions(vexa, 'coach', 20);
  expect(mine.ahead.map((r) => r.id)).toContain(id); expect(coach.ahead.find((r) => r.id === id)).toMatchObject({ name: 'snapking', status: 'confirmed', moving: false });
  expect(mine.ahead.map((r) => +r.startsAt)).toEqual(mine.ahead.map((r) => +r.startsAt).sort((a, b) => a - b)); expect(coach.past).toHaveLength(20); expect(coach.total).toBeGreaterThan(20);
  expect([...coach.ahead, ...coach.past].some((r) => r.status === 'pending_payment' || r.status === 'expired')).toBe(false);
});

/** Answers the way the providers' own packages describe. It proves we ask and read correctly, not that the providers agree. */
describe('the real services, against a pretend provider', () => {
  const T = '22222222-2222-4222-8222-222222222222', P = '11111111-1111-4111-8111-111111111111';
  it('Stripe refunds', () => pretend(({ path }) => {
    const r = (id: string, status: string, more = {}) => ({ id, object: 'refund', status, ...more });
    if (path.startsWith('POST /v1/refunds')) return [200, r('re_new', 'pending')];
    if (path.startsWith('GET /v1/refunds?')) return [200, { object: 'list', data: path.includes('pi_made') ? [r('re_other', 'succeeded', { metadata: {} }), r('re_made', 'succeeded', { metadata: { transfer: T } })] : [] }];
    return [200, r('re_x', path.includes('re_bad') ? 'failed' : 'succeeded', { failure_reason: path.includes('re_bad') ? 'expired_or_canceled_card' : undefined })];
  }, async (port, asked) => {
    const p = stripePayments('sk_test_x', 'whsec_x', { host: '127.0.0.1', port, protocol: 'http' }), ask = { id: T, payment: P, charge: 'pi_1', amount: 2250, currency: 'SGD', ref: null };
    expect(await p.refund(ask)).toMatchObject({ ref: 're_new', state: 'waiting' }); const made = asked.at(-1)!;
    expect(Object.fromEntries(new URLSearchParams(made.body))).toEqual({ payment_intent: 'pi_1', amount: '2250', 'metadata[transfer]': T, 'metadata[payment]': P }); expect(made.headers['idempotency-key']).toBe(`refund-${T}`);
    expect(await p.refund({ ...ask, charge: 'pi_made' })).toMatchObject({ ref: 're_made', state: 'sent' }); expect(asked.at(-1)!.path).toMatch(/^GET/);   // not a second one
    expect(await p.refund({ ...ask, ref: 're_good' })).toMatchObject({ state: 'sent' }); expect(await p.refund({ ...ask, ref: 're_bad' })).toMatchObject({ state: 'failed', why: 'expired_or_canceled_card' });
    const body = JSON.stringify({ id: 'evt_r', object: 'event', type: 'refund.failed', data: { object: { id: 're_1', amount: 2250, currency: 'sgd', metadata: { payment: P } } } });
    expect(await p.read(body, new Headers({ 'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload: body, secret: 'whsec_x' }) }))).toMatchObject({ about: 'refund_failed', payment: P, ref: 're_1' });
  }));
  it('Xendit refunds', () => pretend(({ path }) => {
    if (path === 'POST /refunds') return [200, { id: 'rfd-new', status: 'PENDING', reference_id: T }];
    if (path.startsWith('GET /refunds?')) return path.includes('pr-down') ? [500, { error_code: 'SERVER_ERROR' }] : [200, { data: path.includes('pr-made') ? [{ id: 'rfd-made', status: 'SUCCEEDED', reference_id: T }] : [] }];
    return [200, { id: 'rfd-x', status: path.includes('bad') ? 'FAILED' : 'SUCCEEDED', failure_code: path.includes('bad') ? 'INSUFFICIENT_BALANCE' : null }];
  }, async (port, asked) => {
    const p = xenditPayments('xnd_test', 'token', 'acc-us', `http://127.0.0.1:${port}`), ask = { id: T, payment: P, charge: 'pr-1', amount: 92500, currency: 'PHP', ref: null };
    expect(await p.refund(ask)).toMatchObject({ ref: 'rfd-new', state: 'waiting' }); expect(JSON.parse(asked.at(-1)!.body)).toEqual({ payment_request_id: 'pr-1', reference_id: T, amount: 925, currency: 'PHP', reason: 'CANCELLATION' }); expect(asked.at(-1)!.headers['idempotency-key']).toBe(`refund-${T}`);
    expect(await p.refund({ ...ask, charge: 'pr-made' })).toMatchObject({ ref: 'rfd-made', state: 'sent' }); await expect(p.refund({ ...ask, charge: 'pr-down' })).rejects.toThrow(/500/); expect(asked.filter((a) => a.path === 'POST /refunds')).toHaveLength(1);
    expect(await p.refund({ ...ask, ref: 'rfd-good' })).toMatchObject({ state: 'sent' }); expect(await p.refund({ ...ask, ref: 'rfd-bad' })).toMatchObject({ state: 'failed', why: 'INSUFFICIENT_BALANCE' });
  }));
  it('Resend', () => pretend(({ headers }) => (headers['idempotency-key'] === 'again' ? [409, { name: 'invalid_idempotent_request' }] : headers['idempotency-key'] === 'busy' ? [429, { name: 'rate_limit_exceeded' }] : [200, { id: 'e1' }]), async (port, asked) => {
    const e = resendEmail('re_x', `http://127.0.0.1:${port}`), m = { to: 'a@example.com', subject: 'S', html: '<p>H</p>', text: 'H' };
    await e.send({ ...m, key: 'one' }); expect(asked[0]).toMatchObject({ path: 'POST /emails', headers: { authorization: 'Bearer re_x', 'idempotency-key': 'one' } });
    expect(JSON.parse(asked[0]!.body)).toEqual({ ...m, from: 'Harbourly <hello@harbourly.gg>', reply_to: 'support@harbourly.gg' });
    await e.send({ ...m, key: 'again' }); await expect(e.send({ ...m, key: 'busy' })).rejects.toThrow(/429/);
  }));
});
