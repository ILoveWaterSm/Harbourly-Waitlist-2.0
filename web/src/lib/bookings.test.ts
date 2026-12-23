import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import Stripe from 'stripe';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getOwnBooking, holdTime, letGo, runOut, runOutAll, startPayment, takeMessage } from './bookings';
import { getCoaches, getHours } from './coaches';
import { db, readAs } from './db';
import { BadMessage, paymentsFor, type Message } from './services/payments';
import { pretendToPay, standInPayments } from './services/payments.standin';
import { stripePayments } from './services/stripe';
import { xenditPayments } from './services/xendit';
import { freeTimes } from './time';

beforeAll(() => { process.env.TEST_LOGIN = '1'; });
afterEach(() => vi.unstubAllEnvs());
afterAll(() => db().end());

const sql = () => db(), idOf = async (u: string) => (await sql()`select id from accounts where username = ${u}`)[0]!.id as string;
const [snapking, mossy, tofubao, vexa] = await Promise.all(['snapking', 'mossy', 'tofubao', 'vexa'].map(idOf)) as [string, string, string, string];
/** Vexa's next hour nobody has. */
const freeHour = async () => { const [c] = await getCoaches(null, 'vexa'), h = (await getHours(null, [vexa])).get(vexa)!; return freeTimes(h.weekly, c!.zone, h.taken).at(-1)!; };
const hold = async (who = snapking, at?: Date) => { const r = await holdTime(who, 'vexa', 'valorant', at ?? await freeHour()); if (!('booking' in r)) throw new Error(r.problem); return r.booking; };
const lapse = (id: string) => sql()`update bookings set hold_expires_at = now() - interval '1 second' where id = ${id}`;
const row = async (id: string) => (await sql()`select * from bookings where id = ${id}`)[0]!;
const payments = (id: string) => sql()`select * from payments where booking_id = ${id} order by created_at`;
const mails = async (id: string) => (await sql()`select kind, data->>'as' as "as" from emails where data->>'booking' = ${id} order by id`).map((m) => [m.kind, m.as].filter(Boolean).join(' '));
/** Opens the payment page, and gives back the message the provider would send. */
const paid = async (id: string, who = snapking): Promise<Message> => JSON.parse((await pretendToPay((await startPayment(who, id))!.split('/').pop()!))!.body);

describe('holding a time', () => {
  it('fixes the price, fee and rate, and takes the hour for 30 minutes', async () => {
    const at = await freeHour(), id = await hold(snapking, at), b = await row(id);
    expect(b).toMatchObject({ status: 'pending_payment', price: 4500, platform_fee: 270, total: 4770, commission_rate: '0.120', currency: 'SGD' });
    expect(Math.round((b.hold_expires_at.getTime() - b.created_at.getTime()) / 60000)).toBe(30);
    expect(await holdTime(mossy, 'vexa', 'valorant', at)).toEqual({ problem: 'taken' });
    expect(await hold(snapking, at)).toBe(id);              // the same choice again is the same hold
    await expect(sql()`update bookings set commission_rate = 0 where id = ${id}`).rejects.toThrow(/fixed/);
  });
  it('gives an hour to one of many who ask at once', async () => {
    const at = await freeHour(), all = await Promise.all([snapking, mossy, tofubao].map((g) => holdTime(g, 'vexa', 'valorant', at)));
    expect(all.filter((r) => 'booking' in r)).toHaveLength(1);
    expect(all.filter((r) => 'problem' in r && r.problem === 'taken')).toHaveLength(2);
  });
  it('is one hold when the button is pressed twice', async () => {
    const at = await freeHour(), [a, b] = await Promise.all([holdTime(mossy, 'vexa', 'valorant', at), holdTime(mossy, 'vexa', 'valorant', at)]);
    expect(a).toEqual(b); expect(a).toHaveProperty('booking');
  });
  it('lets go of the earlier hold, but not if the new time can’t be had', async () => {
    const first = await hold(), taken = await freeHour(); await hold(mossy, taken);
    expect(await holdTime(snapking, 'vexa', 'valorant', taken)).toEqual({ problem: 'taken' });
    expect((await row(first)).status).toBe('pending_payment');
    const second = await hold();
    expect((await row(first)).status).toBe('expired'); expect((await row(second)).status).toBe('pending_payment');
    expect(await mails(first)).toEqual([]);                 // their own choice, so no email
  });
  it('is one hold in the end, however many times are asked for at once', async () => {
    const [c] = await getCoaches(null, 'vexa'), h = (await getHours(null, [vexa])).get(vexa)!, times = freeTimes(h.weekly, c!.zone, h.taken).slice(-10);
    const all = await Promise.all(times.map((at) => holdTime(tofubao, 'vexa', 'valorant', at)));
    expect(all.every((r) => 'booking' in r)).toBe(true);
    expect(await sql()`select 1 from bookings where gamer_id = ${tofubao} and status = 'pending_payment'`).toHaveLength(1);
  });
  it('keeps a hold when the same hour can no longer be had for another game', async () => {
    const [two] = await sql()`select coach_id, array_agg(game_id) as games, username from coach_games join accounts a on a.id = coach_id where username in (select username from public_coaches) group by 1, 3 having count(*) > 1 order by 3 limit 1`;
    const [c] = await getCoaches(null, two!.username), h = (await getHours(null, [two!.coach_id])).get(two!.coach_id)!;
    const r = await holdTime(tofubao, two!.username, two!.games[0], freeTimes(h.weekly, c!.zone, h.taken).at(-1)!), id = 'booking' in r ? r.booking : '';
    const soon = new Date(Math.ceil(Date.now() / 3.6e6) * 3.6e6); await sql()`update bookings set starts_at = ${soon} where id = ${id}`;   // now too close to book
    expect(await holdTime(tofubao, two!.username, two!.games[1], soon)).toEqual({ problem: 'gone' });
    expect((await row(id)).status).toBe('pending_payment');
    await letGo(id);
  });
  it('refuses what the page wouldn’t offer', async () => {
    const at = await freeHour(), H = 3.6e6;
    expect(await holdTime(vexa, 'vexa', 'valorant', at)).toEqual({ problem: 'own' });
    expect(await holdTime(snapking, 'vexa', 'riftbound', at)).toEqual({ problem: 'coach' });
    expect(await holdTime(snapking, 'nobody', 'valorant', at)).toEqual({ problem: 'coach' });
    for (const bad of [new Date(at.getTime() + 28 * 24 * H), new Date(Date.now() - 24 * H), new Date(Math.ceil(Date.now() / H) * H), new Date(at.getTime() + 60_000), new Date(at.getTime() + 10 * H)])
      expect(await holdTime(snapking, 'vexa', 'valorant', bad)).toEqual({ problem: 'gone' });
    await sql()`update accounts set phone_verified_at = null where id = ${tofubao}`;
    expect(await holdTime(tofubao, 'vexa', 'valorant', at)).toEqual({ problem: 'phone' });
    await sql()`update accounts set phone_verified_at = now() where id = ${tofubao}`;
  });
  it('an hour whose hold ran out can be taken by the next person, even before it is tidied', async () => {
    const at = await freeHour(), old = await hold(snapking, at);
    expect(await runOut(old)).toBe('kept');                 // not yet
    await lapse(old);
    expect((await getHours(null, [vexa])).get(vexa)!.taken).not.toContainEqual(at);
    const next = await hold(mossy, at);
    expect((await row(old)).status).toBe('expired'); expect((await row(next)).gamer_id).toBe(mossy);
    await runOutAll(); await runOut(old);
    expect(await mails(old)).toEqual(['hold_ended']);       // once
  });
});

describe('paying', () => {
  it('the message confirms it once, however often and however many at once it arrives', async () => {
    const id = await hold(), url = await startPayment(snapking, id);
    expect(await startPayment(snapking, id)).toBe(url);     // the same page, so nobody pays twice
    const m = await paid(id);
    expect((await row(id)).status).toBe('pending_payment'); // paying alone confirms nothing
    await Promise.all([takeMessage('test', m), takeMessage('test', m), takeMessage('test', { ...m, id: m.id + '-again' })]);
    expect(await row(id)).toMatchObject({ status: 'confirmed' });
    expect((await payments(id)).map((p) => [p.status, p.amount, p.provider_charge])).toEqual([['paid', 4770, m.charge]]);
    expect(await mails(id)).toEqual(['payment_received gamer', 'payment_received coach']);
    expect(await sql()`select 1 from transfers where booking_id = ${id}`).toHaveLength(0);
    expect(await startPayment(snapking, id)).toBeNull(); expect(await letGo(id)).toBe('kept'); expect(await runOut(id)).toBe('kept');
  });
  it('two tabs open one page', async () => {
    const id = await hold(), urls = await Promise.all([1, 2, 3].map(() => startPayment(snapking, id)));
    expect(new Set(urls).size).toBe(1); expect(await payments(id)).toHaveLength(1);
  });
  it('letting go shuts the payment page; someone else can’t pay for or see it', async () => {
    const id = await hold(), url = (await startPayment(snapking, id))!;
    expect(await startPayment(mossy, id)).toBeNull(); expect(await getOwnBooking(mossy, id)).toBeNull(); expect(await getOwnBooking(vexa, id)).toBeNull();
    expect(await letGo(id)).toBe('released');
    expect(await pretendToPay(url.split('/').pop()!)).toBeNull();
    expect((await payments(id))[0]!.status).toBe('expired');
  });
  it('money already on its way keeps the time, even after 30 minutes', async () => {
    const at = await freeHour(), id = await hold(snapking, at), m = await paid(id), standing = (s: string) => sql()`update standin.payments set status = ${s} where ref = ${m.ref}`;
    await standing('finishing'); await lapse(id);
    expect(await runOut(id)).toBe('finishing'); expect(await letGo(id)).toBe('finishing');
    expect((await getHours(null, [vexa])).get(vexa)!.taken).toContainEqual(at);   // and nobody else is offered it
    expect('problem' in await holdTime(mossy, 'vexa', 'valorant', at)).toBe(true);
    await takeMessage('test', m); expect(await row(id)).toMatchObject({ status: 'confirmed', payment_finishing: false });
  });
  it('a paid booking is confirmed even if the message never comes', async () => {
    const id = await hold(), m = await paid(id); await lapse(id); await runOutAll();
    expect((await row(id)).status).toBe('confirmed'); expect(await mails(id)).toEqual(['payment_received gamer', 'payment_received coach']);
    await takeMessage('test', { ...m, id: m.id + 'late' });    // then it comes after all
    expect((await payments(id)).map((p) => p.status)).toEqual(['paid']); expect(await sql()`select 1 from transfers where booking_id = ${id}`).toHaveLength(0);
    const other = await hold(); await paid(other); expect(await letGo(other)).toBe('kept'); expect((await row(other)).status).toBe('confirmed');
  });
  it('a slow provider holds up nobody else, and many can pay at once', async () => {
    const [c] = await getCoaches(null, 'vexa'), h = (await getHours(null, [vexa])).get(vexa)!, times = freeTimes(h.weekly, c!.zone, h.taken).slice(-8);
    const made = await Promise.all(times.map(async (at) => (await sql()`insert into bookings (coach_id, gamer_id, game_id, starts_at, currency, price, platform_fee, hold_expires_at)
      values (${vexa}, ${snapking}, 'valorant', ${at}, 'SGD', 4500, 270, now() + interval '30 minutes') returning id`)[0]!.id as string));
    vi.stubEnv('STRIPE_SECRET_KEY', 'sk_test_x'); vi.stubEnv('STRIPE_WEBHOOK_SECRET', 'whsec_x');
    let answer = () => {}; const wait = new Promise<void>((r) => { answer = r; });
    let asked = 0;
    const create = vi.spyOn(Object.getPrototypeOf(new Stripe('sk_test_x').checkout.sessions), 'create').mockImplementation(async () => { const n = ++asked; await wait; return { id: 'cs_' + n, url: 'https://pay.example/' + n }; });
    const opening = Promise.all(made.map((id) => startPayment(snapking, id)));
    await vi.waitFor(() => expect(asked).toBe(8));
    expect(await sql()`select 1 as fine`).toEqual([{ fine: 1 }]);     // eight waiting on the provider, and the database still answers
    await sql()`update bookings set status = 'expired' where id = ${made[0]!}`;
    answer(); const urls = await opening; create.mockRestore(); vi.restoreAllMocks(); vi.unstubAllEnvs();
    expect(urls[0]).toBeNull(); expect(urls.slice(1).every((u) => u?.startsWith('https://pay.example/'))).toBe(true);
    await sql()`update payments set status = 'expired' where booking_id = any(${made}::uuid[])`; await sql()`update bookings set status = 'expired' where id = any(${made}::uuid[]) and status = 'pending_payment'`;
  });
  it('money for a time that has gone is given back in full, once', async () => {
    const id = await hold(), m = await paid(id);
    await sql()`update bookings set status = 'expired' where id = ${id}`;
    await takeMessage('test', m); await takeMessage('test', { ...m, id: m.id + 'b' });
    expect((await row(id)).status).toBe('expired');
    expect(await sql()`select kind, amount, currency, status from transfers where booking_id = ${id}`).toEqual([{ kind: 'refund', amount: 4770, currency: 'SGD', status: 'pending' }]);
    expect((await getOwnBooking(snapking, id))!.payment).toBe('returned'); expect(await mails(id)).toEqual(['payment_returned']);
  });
  it('a second payment for one booking is given back, and the first stands', async () => {
    const id = await hold(), m = await paid(id); await takeMessage('test', m);
    await takeMessage('test', { ...m, id: m.id + 'x', ref: m.ref + 'x', charge: 'ch_other' });
    expect((await row(id)).status).toBe('confirmed');
    expect((await payments(id)).map((p) => p.status).sort()).toEqual(['paid', 'returned']);
    await takeMessage('test', { ...m, id: m.id + 'y', ref: m.ref + 'x', charge: 'ch_other' });   // told twice about the same extra one
    expect((await getOwnBooking(snapking, id))!.payment).toBe('paid');
    expect(await sql()`select p.provider_charge from transfers t join payments p on p.id = t.payment_id where t.booking_id = ${id}`).toEqual([{ provider_charge: 'ch_other' }]);
  });
  it('an unknown payment changes nothing, and is asked for again; a wrong amount goes back, exactly as it came', async () => {
    const id = await hold(), m = await paid(id);
    await expect(takeMessage('test', { ...m, payment: 'x' })).rejects.toThrow(/don't know/);
    await expect(takeMessage('stripe', m)).rejects.toThrow(/don't know/);
    expect((await row(id)).status).toBe('pending_payment');
    await takeMessage('test', { ...m, amount: 1 }); expect((await row(id)).status).toBe('expired');
    expect(await sql()`select kind, amount, currency from transfers where booking_id = ${id}`).toEqual([{ kind: 'refund', amount: 1, currency: 'SGD' }]);
    expect(await mails(id)).toEqual(['payment_returned']);
  });
  it('a failed payment can be tried again; a late "failed" doesn’t undo a paid one', async () => {
    const id = await hold(), url = await startPayment(snapking, id), [p] = await payments(id);
    const m = { payment: p!.id, ref: p!.provider_ref, charge: null, amount: 0, currency: '' };
    await takeMessage('test', { ...m, id: 'f1' + id, about: 'failed' });
    expect((await getOwnBooking(snapking, id))!.payment).toBe('failed');
    const again = await paid(id); expect(await startPayment(snapking, id)).not.toBe(url);
    await takeMessage('test', again); await takeMessage('test', { ...m, id: 'f2' + id, payment: again.payment, ref: again.ref, about: 'failed' });
    expect((await row(id)).status).toBe('confirmed'); expect((await payments(id)).at(-1)!.status).toBe('paid');
  });
  it('the coach sees who booked, but never how it was paid', async () => {
    const id = await hold(); await takeMessage('test', await paid(id));
    const [seen] = await readAs(vexa, (tx) => tx`select gamer_username, payment, platform_fee, total from booking_people where booking_id = ${id}`);
    expect(seen).toEqual({ gamer_username: 'snapking', payment: null, platform_fee: null, total: null });
    for (const secret of ['platform_fee', 'total', '*']) await expect(readAs(vexa, (tx) => tx.unsafe(`select ${secret} from bookings`))).rejects.toThrow(/permission denied/);
    expect(await readAs(mossy, (tx) => tx`select 1 from booking_people where booking_id = ${id}`)).toHaveLength(0);
    await expect(readAs(null, (tx) => tx`select 1 from booking_people`)).rejects.toThrow(/permission denied/);
  });
});

it('the payment stand-in never runs on the live site', () => {
  vi.stubEnv('VERCEL_ENV', 'production');
  for (const start of [standInPayments, () => paymentsFor('stripe'), () => paymentsFor('xendit')]) expect(start).toThrow();
});

/** Answers the way the providers document. It proves we ask and read correctly, not that the providers agree. */
describe('the real services, against a pretend provider', () => {
  type Asked = { path: string; body: string; headers: IncomingMessage['headers'] };
  async function pretend(answer: (a: Asked) => [number, object], run: (port: number, asked: Asked[]) => Promise<void>) {
    const asked: Asked[] = [], server = createServer(async (req, res) => {
      let body = ''; for await (const part of req) body += part;
      const a = { path: `${req.method} ${req.url}`, body, headers: req.headers }; asked.push(a);
      const [status, json] = answer(a); res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(json));
    }).listen(0);
    await new Promise((r) => server.once('listening', r));
    try { await run((server.address() as AddressInfo).port, asked); } finally { server.close(); }
  }
  const order = { id: '11111111-1111-4111-8111-111111111111', amount: 196100, currency: 'PHP', title: 'One-hour session', email: 'a@example.com', until: new Date(Date.now() + 5 * 60_000), doneUrl: 'https://app.example/done', stoppedUrl: 'https://app.example/done?stopped=1' };

  it('Stripe', () => pretend(({ path }) => {
    if (path === 'POST /v1/checkout/sessions') return [200, { id: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' }];
    if (path.endsWith('/expire')) return path.includes('cs_open') ? [200, { id: 'cs_open', status: 'expired' }] : [400, { error: { type: 'invalid_request_error', message: 'Only Checkout Sessions with a status in ["open"] can be expired.' } }];
    const slow = path.includes('cs_slow') || path.includes('cs_failed'), done = slow || path.includes('cs_paid');
    return [200, { id: 'cs_1', client_reference_id: order.id, amount_total: 196100, currency: 'php', status: done ? 'complete' : path.includes('cs_old') ? 'expired' : 'open',
      payment_status: slow ? 'unpaid' : 'paid', payment_intent: { id: 'pi_1', status: path.includes('cs_failed') ? 'requires_payment_method' : slow ? 'processing' : 'succeeded' } }];
  }, async (port, asked) => {
    const p = stripePayments('sk_test_x', 'whsec_x', { host: '127.0.0.1', port, protocol: 'http' });
    expect(await p.open(order)).toEqual({ ref: 'cs_1', url: 'https://checkout.stripe.com/c/pay/cs_1' });
    const f = Object.fromEntries(new URLSearchParams(asked[0]!.body));
    expect(f).toMatchObject({ mode: 'payment', client_reference_id: order.id, 'line_items[0][price_data][unit_amount]': '196100', 'line_items[0][price_data][currency]': 'php', 'adaptive_pricing[enabled]': 'false', cancel_url: order.stoppedUrl });
    expect(+f.expires_at! * 1000 - Date.now()).toBeGreaterThan(30 * 60_000); // Stripe's shortest
    expect(await p.close('cs_open')).toBe('closed'); expect(await p.close('cs_old')).toBe('closed'); expect(await p.close('cs_slow')).toBe('finishing'); expect(await p.close('cs_failed')).toBe('closed');
    expect(await p.close('cs_paid')).toEqual({ id: 'looked:cs_paid', about: 'paid', payment: order.id, ref: 'cs_1', charge: 'pi_1', amount: 196100, currency: 'PHP' });
    await expect(p.close('cs_stuck')).rejects.toThrow();

    const session = { id: 'cs_1', object: 'checkout.session', client_reference_id: order.id, payment_status: 'paid', payment_intent: 'pi_1', amount_total: 196100, currency: 'php' };
    const send = (type: string, change = {}, secret = 'whsec_x', timestamp = Math.floor(Date.now() / 1000)) => {
      const body = JSON.stringify({ id: 'evt_1', object: 'event', type, data: { object: { ...session, ...change } } });
      return p.read(body, new Headers({ 'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload: body, secret, timestamp }) }));
    };
    const paidMessage = { id: 'evt_1', about: 'paid', payment: order.id, ref: 'cs_1', charge: 'pi_1', amount: 196100, currency: 'PHP' };
    expect(await send('checkout.session.completed')).toEqual(paidMessage);
    expect(await send('checkout.session.completed', { payment_status: 'unpaid' })).toBeNull();
    expect(await send('checkout.session.async_payment_succeeded')).toEqual(paidMessage);
    expect(await send('checkout.session.async_payment_failed', { payment_status: 'unpaid' })).toMatchObject({ about: 'failed' });
    expect(await send('checkout.session.expired', { payment_status: 'unpaid', payment_intent: null })).toMatchObject({ about: 'expired' });
    expect(await send('customer.created')).toBeNull(); expect(await send('checkout.session.completed', { client_reference_id: null })).toBeNull();
    await expect(send('checkout.session.completed', {}, 'whsec_other')).rejects.toThrow(BadMessage);
    await expect(send('checkout.session.completed', {}, 'whsec_x', Math.floor(Date.now() / 1000) - 3600)).rejects.toThrow(BadMessage);
    await expect(p.read('{}', new Headers())).rejects.toThrow(BadMessage);
  }));

  it('Xendit', () => pretend(({ path }) => {
    const session = (status: string) => ({ payment_session_id: 'ps-1', reference_id: order.id, status, amount: 1961, currency: 'PHP', payment_request_id: 'pr-1', payment_id: 'py-1' });
    if (path === 'POST /sessions') return [201, { ...session('ACTIVE'), payment_link_url: 'https://xen.to/x' }];
    if (path.endsWith('/cancel')) return path.includes('ps-open') ? [200, session('CANCELED')] : path.includes('ps-down') ? [500, {}] : [422, { error_code: 'INVALID_SESSION_STATUS' }];
    return [200, session(path.includes('ps-paid') ? 'COMPLETED' : path.includes('ps-old') ? 'EXPIRED' : 'ACTIVE')];
  }, async (port, asked) => {
    const p = xenditPayments('xnd_test', 'token', `http://127.0.0.1:${port}`);
    expect(await p.open(order)).toEqual({ ref: 'ps-1', url: 'https://xen.to/x' });
    const sent = JSON.parse(asked[0]!.body);
    expect(sent).toMatchObject({ reference_id: order.id, session_type: 'PAY', mode: 'PAYMENT_LINK', amount: 1961, currency: 'PHP', country: 'PH', cancel_return_url: order.stoppedUrl });
    expect(new Date(sent.expires_at).getTime() - Date.now()).toBeGreaterThan(10 * 60_000);
    expect(asked[0]!.headers.authorization).toBe('Basic ' + Buffer.from('xnd_test:').toString('base64'));
    expect(await p.close('ps-open')).toBe('closed'); expect(await p.close('ps-old')).toBe('closed'); expect(await p.close('ps-paid')).toEqual({ id: 'ps-1:COMPLETED', about: 'paid', payment: order.id, ref: 'ps-1', charge: 'pr-1', amount: 196100, currency: 'PHP' });
    await expect(p.close('ps-down')).rejects.toThrow(/500/); await expect(p.close('ps-stuck')).rejects.toThrow();

    const tell = (id: string, token = 'token', event = 'payment_session.completed') => p.read(JSON.stringify({ event, data: { payment_session_id: id, status: 'COMPLETED', amount: 1 } }), new Headers({ 'x-callback-token': token }));
    expect(await tell('ps-paid')).toEqual({ id: 'ps-1:COMPLETED', about: 'paid', payment: order.id, ref: 'ps-1', charge: 'pr-1', amount: 196100, currency: 'PHP' });
    expect(await tell('ps-open')).toBeNull();               // says completed, but Xendit itself says it isn't
    expect(await tell('ps-old')).toMatchObject({ about: 'expired' }); expect(await tell('ps-paid', 'token', 'payment.capture')).toBeNull();
    await expect(tell('ps-paid', 'wrong')).rejects.toThrow(BadMessage); await expect(tell('ps-paid', '')).rejects.toThrow(BadMessage);
  }));
});
