import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { booked, idOf, KAIRO, mails, money, row } from '../test/booked';
import { pretend } from '../test/provider';
import { autoRelease, confirmSession, getReview, postReview } from './after';
import { db } from './db';
import { compose, type Facts } from './emails';
import { sendEmails } from './mailer';
import { settle } from './money';
import { stripePayments } from './services/stripe';
import { xenditPayments } from './services/xendit';
import { getSession } from './sessions';
import { DAY, HOUR, MINUTE } from './time';
import { sendPayouts } from './transfers';

beforeAll(() => { process.env.TEST_LOGIN = '1'; });
afterAll(() => db().end());
const sql = () => db(), [snapking, mossy, vexa] = await Promise.all(['snapking', 'mossy', 'vexa'].map(idOf)) as [string, string, string];
beforeEach(async () => { await sql()`delete from emails`; await sql()`delete from standin.emails`; await sql()`delete from transfers`; });
const transfer = async (id: string) => (await sql()`select * from transfers where booking_id = ${id} and kind = 'payout'`)[0]!;

describe('settling a booking', () => {
  it('works out the same amounts in the database as the pages show, for any price and rate', async () => {
    const seen: string[] = [], want: string[] = [];
    await sql().begin(async (tx) => {
      const id = await booked({ status: 'disputed' });
      for (const price of [1, 3, 25, 1050, 3001, 4500, 4525, 4537, 5001, 9999, 185000, 43001, 185013]) for (const rate of [0, 0.05, 0.1, 0.12, 0.125, 0.15]) for (const how of ['paid', 'refunded', 'split'] as const) {
        const fee = Math.round(price * 0.06), s = settle[how](price, how === 'refunded' ? fee : rate);
        want.push(`${price} ${rate} ${how} ${s.gamerRefund} ${s.coachPayout}`);
        await tx.savepoint(async (sp) => {
          await sp`set local session_replication_role = replica`;   // the price of a booking is fixed; here it's only the sums that matter
          await sp`update bookings set price = ${price}, platform_fee = ${fee}, commission_rate = ${rate} where id = ${id}`; await sp`set local session_replication_role = origin`;
          await sp`select settle_booking(${id}, ${how})`;
          const [b] = await sp`select gamer_refund, coach_payout from bookings where id = ${id}`, sent = Object.fromEntries((await sp`select kind, amount from transfers where booking_id = ${id}`).map((t) => [t.kind, t.amount]));
          expect([sent.refund ?? 0, sent.payout ?? 0]).toEqual([b!.gamer_refund, b!.coach_payout]);
          seen.push(`${price} ${rate} ${how} ${b!.gamer_refund} ${b!.coach_payout}`); throw new Error('undo');
        }).catch((e: Error) => { if (e.message !== 'undo') throw e; });
      }
    });
    expect(seen).toEqual(want);
  });
  it('refuses a booking that is not waiting, and one that was never paid', async () => {
    const id = await booked({ status: 'confirmed' }); await expect(sql()`select settle_booking(${id}, 'paid')`).rejects.toThrow(/cannot be settled/);
    const unpaid = await booked(); await sql()`delete from payments where booking_id = ${unpaid}`; await expect(sql()`select settle_booking(${unpaid}, 'paid')`).rejects.toThrow(/no payment/); expect((await row(unpaid)).status).toBe('pending_confirmation');
  });
});

describe('confirming', () => {
  it('pays the coach the price less commission, once, and tells both', async () => {
    for (const [make, payout] of [[{}, '3960 SGD'], [KAIRO, '162800 PHP']] as const) {
      const id = await booked(make), both = await Promise.all([confirmSession(snapking, id), confirmSession(snapking, id), autoRelease()]);
      expect(both.slice(0, 2).filter(Boolean)).toHaveLength(1); expect(await money(id)).toEqual({ payout });
      expect(await row(id)).toMatchObject({ status: 'completed', gamer_refund: 0, coach_payout: parseInt(payout) }); expect(await mails(id)).toEqual(['review_due gamer', 'session_confirmed coach', 'session_confirmed gamer']);
    }
  });
  it('is only for the gamer of a session that waits for it', async () => {
    const id = await booked(); for (const who of [vexa, mossy]) expect(await confirmSession(who, id)).toBe(false);
    expect(await confirmSession(snapking, await booked({ status: 'disputed' }))).toBe(false); expect(await confirmSession(snapking, await booked({ status: 'in_session' }))).toBe(false);
  });
  it('happens by itself at 72 hours and not before; one that can’t be settled holds up no other', async () => {
    const at = (ms: number) => ({ more: { release_at: new Date(Date.now() + ms) } }), early = await booked(at(MINUTE)), due = await booked(at(-1000)), stuck = await booked(at(-DAY)), reported = await booked({ ...at(-1000), status: 'disputed' });
    await sql()`delete from payments where booking_id = ${stuck}`; await autoRelease();
    expect(await Promise.all([early, due, stuck, reported].map(async (id) => (await row(id)).status))).toEqual(['pending_confirmation', 'completed', 'pending_confirmation', 'disputed']); expect(await money(due)).toEqual({ payout: '3960 SGD' });
    await sql()`update bookings set status = 'disputed' where id = ${stuck}`;
  });
});

describe('payouts', () => {
  it('go to the coach’s account once, and then the coach is told', async () => {
    const id = await booked(); await confirmSession(snapking, id); await Promise.all([sendPayouts(), sendPayouts(), sendPayouts()]);
    const t = await transfer(id); expect(t).toMatchObject({ status: 'sent', provider_ref: 'tr_' + t.id, attempts: 1 }); expect(await sql()`select account, amount, currency from standin.payouts where id = ${t.id}`).toEqual([{ account: 'test_vexa', amount: 3960, currency: 'SGD' }]);
    expect((await getSession(vexa, 'coach', id))!.paidOutAt).toBeInstanceOf(Date); expect((await getSession(snapking, 'gamer', id))!.paidOutAt).toBeNull();
    await sendEmails(); const [m] = await sql()`select * from standin.emails where key like 'payment_released%'`; expect(m!.subject).toBe('You’ve been paid S$39.60'); expect(m!.plain).toContain('Commission: −S$5.40');
  });
  it('wait and try again while the provider is down or still working, and stop when it refuses', async () => {
    const id = await booked(); await confirmSession(snapking, id); const { id: t } = await transfer(id), again = async (state: string) => { await sql()`update standin.payouts set state = ${state} where id = ${t}`; await sql()`update transfers set next_try_at = now() where id = ${t}`; await sendPayouts(); return transfer(id); };
    await sql()`insert into standin.payouts values (${t}, 'test_vexa', 3960, 'SGD', 'down')`; await sendPayouts();
    let now = await transfer(id); expect(now).toMatchObject({ status: 'pending', attempts: 1 }); expect(+now.next_try_at).toBeGreaterThan(Date.now() + MINUTE);
    now = await again('waiting'); expect(now).toMatchObject({ status: 'pending', provider_ref: 'tr_' + t }); expect(+now.next_try_at).toBeGreaterThan(Date.now() + 50 * MINUTE);
    now = await again('failed'); expect(now).toMatchObject({ status: 'failed' }); expect((await getSession(vexa, 'coach', id))!.paidOutAt).toBeNull(); expect(await mails(id)).not.toContain('payment_released coach');
  });
  it('never go to an account that isn’t verified, or is with another provider', async () => {
    const id = await booked(); await confirmSession(snapking, id);
    try {
      await sql()`update coaches set payout_status = 'in_progress' where id = ${vexa}`; await sendPayouts(); expect(await transfer(id)).toMatchObject({ status: 'pending', last_error: expect.stringMatching(/no verified payout account/) });
      await sql()`update coaches set payout_status = 'verified' where id = ${vexa}`; await sql()`update payments set provider = 'xendit' where booking_id = ${id}`; await sql()`update transfers set next_try_at = now(), attempts = 44 where booking_id = ${id}`; await sendPayouts();
      expect(await transfer(id)).toMatchObject({ status: 'failed', last_error: expect.stringMatching(/paid by stripe/) }); expect(await sql()`select 1 from standin.payouts where id = ${(await transfer(id)).id}`).toHaveLength(0);
    } finally { await sql()`update coaches set payout_status = 'verified' where id = ${vexa}`; }
  });
});

describe('what we ask the providers', () => {
  const T = '22222222-2222-4222-8222-222222222222', P = '11111111-1111-4111-8111-111111111111';
  it('Stripe transfers', () => pretend(({ path }) => {
    if (path.startsWith('GET /v1/transfers?')) return [200, { object: 'list', data: path.includes('made') ? [{ id: 'tr_other', metadata: {} }, { id: 'tr_made', reversed: false, metadata: { transfer: T } }] : [] }];
    return path.startsWith('GET /v1/payment_intents/') ? [200, { id: 'pi_1', latest_charge: path.includes('pi_none') ? null : 'ch_1' }] : [200, { id: 'tr_new' }];
  }, async (port, asked) => {
    const p = stripePayments('sk_test_x', 'whsec_x', { host: '127.0.0.1', port, protocol: 'http' }), ask = { id: T, payment: P, charge: 'pi_1', account: 'acct_1', amount: 3960, currency: 'SGD' };
    expect(await p.payout(ask)).toEqual({ ref: 'tr_new', state: 'sent' }); const made = asked.at(-1)!; expect(made.path).toBe('POST /v1/transfers'); expect(made.headers['idempotency-key']).toBe(`payout-${T}`);
    expect(Object.fromEntries(new URLSearchParams(made.body))).toEqual({ amount: '3960', currency: 'sgd', destination: 'acct_1', source_transaction: 'ch_1', transfer_group: P, 'metadata[transfer]': T, 'metadata[payment]': P });
    expect(await p.payout({ ...ask, payment: 'made' })).toMatchObject({ ref: 'tr_made', state: 'sent' }); await expect(p.payout({ ...ask, charge: 'pi_none' })).rejects.toThrow(/no charge/); expect(asked.filter((a) => a.path.startsWith('POST'))).toHaveLength(1);
  }));
  it('Xendit transfers', () => pretend(({ path, body }) => {
    if (path.startsWith('GET')) return path.includes('made') ? [200, { transfer_id: 'tfr-made', reference: 'made', status: 'SUCCESSFUL' }] : path.includes('down') ? [500, { error_code: 'SERVER_ERROR' }] : [404, { error_code: 'DATA_NOT_FOUND' }];
    return JSON.parse(body).amount > 5000 ? [400, { error_code: 'INSUFFICIENT_BALANCE' }] : [200, { transfer_id: 'tfr-new', reference: T, status: 'PENDING' }];
  }, async (port, asked) => {
    const p = xenditPayments('xnd_test', 'token', 'acc-us', `http://127.0.0.1:${port}`), ask = { id: T, payment: P, charge: 'pr-1', account: 'acc-coach', amount: 162800, currency: 'PHP' };
    expect(await p.payout(ask)).toEqual({ ref: 'tfr-new', state: 'waiting' }); expect(asked[0]!.path).toBe(`GET /transfers/reference=${T}`); expect(JSON.parse(asked.at(-1)!.body)).toEqual({ reference: T, amount: 1628, source_user_id: 'acc-us', destination_user_id: 'acc-coach' });
    expect(await p.payout({ ...ask, id: 'made' })).toMatchObject({ ref: 'tfr-made', state: 'sent' }); await expect(p.payout({ ...ask, id: 'down' })).rejects.toThrow(/500/); expect(asked.filter((a) => a.path.startsWith('POST'))).toHaveLength(1);
    await expect(p.payout({ ...ask, amount: 999999 })).rejects.toThrow(/INSUFFICIENT_BALANCE/);
  }));
});

describe('reviews', () => {
  const done = (ago = HOUR, more = {}) => booked({ status: 'completed', more: { completed_at: new Date(Date.now() - ago), ...more } });
  it('one for each completed session, by its gamer, for 30 days, and both can read it', async () => {
    const id = await done(); for (const who of [vexa, mossy]) expect(await postReview(who, id, 5, null)).toBe(false);
    const two = await Promise.all([postReview(snapking, id, 4, 'Good on lineups'), postReview(snapking, id, 1, null)]); expect(two.filter(Boolean)).toHaveLength(1); const mine = await getReview(snapking, id); expect(await getReview(vexa, id)).toEqual(mine); expect(await postReview(snapking, id, 2, 'Changed my mind')).toBe(false);
    expect(await postReview(snapking, await done(30 * DAY - MINUTE), 5, null)).toBe(true); expect(await postReview(snapking, await done(30 * DAY), 5, null)).toBe(false);
    for (const status of ['pending_confirmation', 'refunded', 'cancelled', 'disputed']) expect(await postReview(snapking, await booked({ status }), 5, null)).toBe(false);
  });
});

describe('emails', () => {
  const b: Facts = { id: 'x', status: 'completed', startsAt: new Date('2026-08-07T12:00Z'), movedFrom: null, game: 'Valorant', coach: 'Kairo', gamer: 'snapking', currency: { code: 'PHP', symbol: '₱', minorDigits: 2, displayStep: 10, perSgd: 44 }, price: 185000, total: 196100, rate: 0.12,
    releaseAt: new Date('2026-08-10T13:00Z'), completedAt: new Date('2026-08-07T14:00Z'), reviewed: false, cancelledBy: null, refund: 0, coachPayout: 162800 };
  const say = (kind: string, as: string, more: Partial<Facts> = {}, now = b.completedAt!) => compose({ kind, data: { as, path: '/p' }, zone: 'Asia/Singapore', now, b: { ...b, ...more } });
  it('say who confirmed, and show the coach’s sums only to the coach', () => {
    expect(say('session_confirmed', 'coach')!.subject).toBe('snapking confirmed your session'); expect(say('session_confirmed', 'coach')!.lines.join(' ')).toContain('₱1,628.00');
    expect(say('session_confirmed', 'gamer', { completedAt: b.releaseAt })!.subject).toBe('Your session with Kairo was confirmed automatically'); expect(JSON.stringify(say('session_confirmed', 'gamer'))).not.toContain('1,628');
    expect(say('payment_released', 'coach')!.facts).toContainEqual(['Commission', '−₱222.00']); expect(say('payment_released', 'coach', { status: 'cancelled', coachPayout: 81400 })!.lines[0]).toContain('half your price');
  });
  it('ask for a review only while one can be left', () => {
    expect(say('review_due', 'gamer')!.lines.join(' ')).toContain('until Sun 6 Sep'); expect(say('review_due', 'gamer', { reviewed: true })).toBeNull(); expect(say('review_due', 'gamer', {}, new Date('2026-09-07T00:00Z'))).toBeNull();
  });
});
