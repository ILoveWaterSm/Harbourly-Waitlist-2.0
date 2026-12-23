import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { booked, idOf, KAIRO, mails, money, row } from '../test/booked';
import { confirmSession } from './after';
import { db } from './db';
import { sendEmails } from './mailer';
import { fileReport, getReports, respond } from './reports';
import { sendPayouts } from './transfers';

beforeAll(() => { process.env.TEST_LOGIN = '1'; });
afterAll(() => db().end());
const sql = () => db(), [snapking, vexa, kairo] = await Promise.all(['snapking', 'vexa', 'kairo.gg'].map(idOf)) as [string, string, string];
beforeEach(async () => { await sql()`delete from emails`; await sql()`delete from standin.emails`; await sql()`delete from transfers`; });
const run = async (fn: string, id: string, ...rest: unknown[]) => Object.values((await sql().unsafe(`select team.${fn}($1${rest.map((_, i) => `, $${i + 2}`).join('')})`, [id, ...rest] as never[]))[0]!)[0] as string;
const reported = async (who = snapking, reason = 'ended_early', make = {}) => { const id = await booked(make); expect(await fileReport(who, id, reason, 'It went wrong.', [], new Date())).toBe('done'); return { id, d: (await sql()`select id from disputes where booking_id = ${id}`)[0]!.id as string }; };
const over = (d: string) => sql()`update disputes set respond_by = now() where id = ${d}`;

describe('the team', () => {
  it('refunds, releases and splits, once the other person has responded or had their time', async () => {
    const a = await reported(kairo, 'gamer_no_show', KAIRO); await expect(run('split', a.d)).rejects.toThrow(/They can still respond, until \d\d \w+ \d\d:\d\d UTC.*early => true/); expect((await row(a.id)).status).toBe('disputed');
    await respond(snapking, a.id, 'Sorry, I overslept.', []); expect(await run('split', a.d)).toContain('Back to the gamer: PHP 925.00. To the coach: PHP 814.00.'); expect(await money(a.id)).toEqual({ refund: '92500 PHP', payout: '81400 PHP' });
    const b = await reported(); await over(b.d); expect(await run('refund', b.d, '  ')).toContain('SGD 47.70. To the coach: SGD 0.00'); expect((await getReports(snapking, b.id))[0]).toMatchObject({ outcome: 'refunded', note: null });
    const c = await reported(); await expect(run('release', c.d, null, true)).rejects.toThrow(/needs a note/); await run('release', c.d, ' It went ahead. ', true); expect(await money(c.id)).toEqual({ payout: '3960 SGD' }); expect((await getReports(vexa, c.id))[0]).toMatchObject({ outcome: 'paid', note: 'It went ahead.' });
    await expect(run('refund', c.d)).rejects.toThrow(/already settled/); await expect(run('refund', crypto.randomUUID())).rejects.toThrow(/There is no report/); await expect(run('split', (await reported()).d, 'x', true)).rejects.toThrow(/Only a report/);
  });
  it('decides once, however many times it’s pressed, and a late response can’t slip in after', async () => {
    const { id, d } = await reported(); const all = await Promise.allSettled([run('refund', d, 'Clear', true), run('release', d, 'Clear', true), respond(vexa, id, 'Wait', [])]);
    expect(all.slice(0, 2).filter((r) => r.status === 'fulfilled')).toHaveLength(1); expect(Object.keys(await money(id))).toHaveLength(1); expect((await mails(id)).filter((m) => m.startsWith('report_outcome'))).toHaveLength(2);
  });
  it('answers a payment problem, to the person who asked only', async () => {
    const id = await booked(); await confirmSession(snapking, id); await fileReport(snapking, id, 'charged_twice', 'Twice', [], new Date()); await sql()`delete from emails`; const d = (await getReports(snapking, id))[0]!.id;
    await run('look_into', d); await expect(run('look_into', d)).rejects.toThrow(/still open/); await expect(run('answer', d, ' ')).rejects.toThrow(/needs words/); await expect(run('refund', d)).rejects.toThrow(/about a payment/);
    await run('answer', d, 'The second charge was a hold, and is gone.'); expect(await mails(id)).toEqual(['report_outcome gamer']); await sendEmails(); expect((await sql()`select plain from standin.emails`)[0]!.plain).toContain('From the team: “The second charge was a hold, and is gone.”'); await expect(run('answer', d, 'Again')).rejects.toThrow(/no open payment problem/); await expect(run('answer', (await reported()).d, 'x')).rejects.toThrow(/team\.refund/);
  });
  it('sees stuck money, and has it tried again or notes that it was sent by hand', async () => {
    const stuck = async () => { const id = await booked(); await confirmSession(snapking, id); const [t] = await sql()`update transfers set status = 'failed', last_error = 'No account' where booking_id = ${id} returning id`; return t!.id as string; };
    const a = await stuck(), b = await stuck(); expect(await sql()`select kind, amount::float as amount, coach from team.stuck_money where transfer = ${a}`).toEqual([{ kind: 'payout', amount: 39.6, coach: 'vexa' }]);
    await sql()`delete from emails`; await expect(run('sent_by_hand', b, '')).rejects.toThrow(/reference/); await run('sent_by_hand', b, 'po_9'); await run('try_again', a); await sendPayouts(); expect((await sql()`select status from transfers where id in ${sql()([a, b])}`).map((t) => t.status)).toEqual(['sent', 'sent']);
    expect(await sql()`select 1 from standin.payouts where id = ${b}`).toHaveLength(0); expect(await sql()`select 1 from emails where kind = 'payment_released'`).toHaveLength(2); await expect(run('try_again', a)).rejects.toThrow(/no failed/);
  });
  it('tries again under a new name only once the provider has refused for good', async () => {
    const id = await booked(); await confirmSession(snapking, id); const one = async () => (await sql()`select * from transfers where booking_id = ${id}`)[0]!, t = (await one()).id as string, state = (s: string) => sql()`insert into standin.payouts values (${t}, 'test_vexa', 3960, 'SGD', ${s}) on conflict (id) do update set state = ${s}`;
    // Never heard back: it may have gone out, so the same name.
    await state('down'); await sql()`update transfers set attempts = 44 where id = ${t}`; await sendPayouts(); expect(await one()).toMatchObject({ status: 'failed', refused: false }); await run('try_again', t); expect(await one()).toMatchObject({ sent_as: null, status: 'pending' });
    await state('failed'); await sendPayouts(); expect(await one()).toMatchObject({ status: 'failed', refused: true, provider_ref: 'tr_' + t }); await run('try_again', t); expect((await one()).provider_ref).toBeNull(); await sendPayouts();
    const now = await one(); expect(now).toMatchObject({ status: 'sent', provider_ref: 'tr_' + now.sent_as }); expect(now.sent_as).not.toBe(t); expect(await sql()`select state from standin.payouts where id in ${sql()([t, now.sent_as])} order by state`).toEqual([{ state: 'failed' }, { state: 'sent' }]);
  });
  it('reads both sides, who came, and the chat of reported sessions only', async () => {
    const { id, d } = await reported(), quiet = await booked(); for (const x of [id, quiet]) { await sql()`insert into messages (booking_id, sender_id, body, key) values (${x}, ${vexa}, 'hello', gen_random_uuid())`; await sql()`insert into attendance (booking_id, account_id, visit, joined_at) values (${x}, ${vexa}, gen_random_uuid(), now())`; }
    const [r] = await sql()`select *, price::float as cost, gamer_paid::float as paid from team.reports where report = ${d}`; expect(r).toMatchObject({ gamer: 'snapking', coach: 'vexa', cost: 45, paid: 47.7, booking: id }); expect(r!.wait_until).not.toBeNull();
    expect(await sql()`select username, body from team.chat where booking in ${sql()([id, quiet])}`).toEqual([{ username: 'vexa', body: 'hello' }]); expect((await sql()`select role from team.attendance where booking = ${id}`)[0]!.role).toBe('coach'); expect(await sql()`select * from team.evidence where report = ${d}`).toHaveLength(0);
  });
});
