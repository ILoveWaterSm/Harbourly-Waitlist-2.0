import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import { booked, idOf, mails, money, row } from '../test/booked';
import { pretend } from '../test/provider';
import { autoRelease, confirmSession, postReview } from './after';
import { getDashboard } from './dashboard';
import { db, readAs } from './db';
import { compose } from './emails';
import { fileProblem, LARGEST_FILE } from './evidence';
import { sendEmails } from './mailer';
import { choices, closeResponses, fileReport, getReports, paymentReportUntil, respond } from './reports';
import { supabaseFiles } from './services/files';
import { standInFiles } from './services/files.standin';
import { getSession } from './sessions';
import { DAY, HOUR, MINUTE } from './time';
import { cleaned, dropUnused, finishUpload, openFile, startUpload } from './uploads';

beforeAll(() => { process.env.TEST_LOGIN = '1'; });
afterAll(() => db().end());
const sql = () => db(), [snapking, mossy, vexa] = await Promise.all(['snapking', 'mossy', 'vexa'].map(idOf)) as [string, string, string], now = () => new Date();
beforeEach(async () => { await sql()`delete from emails`; await sql()`delete from standin.emails`; await sql()`delete from transfers`; });

const file = (who: string, id: string, reason = 'ended_early', files: string[] = []) => fileReport(who, id, reason, 'It ended at 20:32.', files, now());
const one = async (id: string) => (await sql()`select * from disputes where booking_id = ${id} order by created_at desc limit 1`)[0]!;
const came = (id: string, who: string, joined: Date, left: Date | null = null) => sql()`insert into attendance (booking_id, account_id, visit, joined_at, left_at, how) values (${id}, ${who}, ${crypto.randomUUID()}, ${joined}, ${left}, ${left && 'left'})`;
const start = async (id: string) => (await row(id)).starts_at as Date;
const expire = (id: string) => sql()`update disputes set respond_by = now(), auto_refund_at = case when auto_refund_at is not null then now() end where booking_id = ${id}`;
const photo = () => sharp({ create: { width: 60, height: 40, channels: 3, background: '#2d6' } }).jpeg().withExif({ IFD0: { Make: 'Harbour Phone' }, IFD3: { GPSLatitude: '1/1 17/1 0/1' } }).toBuffer();
/** A file as the browser sends it. */
async function sent(who: string, body: Buffer, name = 'shot.jpg', type = 'image/jpeg') {
  const made = await startUpload(who, { kind: 'evidence', name, type, bytes: body.length }) as { id: string }; await standInFiles().write(`raw/${made.id}`, body, type);
  return made.id;
}
const ready = async (who = snapking) => { const id = await sent(who, await photo()); expect(await finishUpload(who, id)).toBeNull(); return id; };

describe('what can be reported, and when', () => {
  const at = new Date('2026-10-07T12:00Z'), t = (min: number) => new Date(+at + min * MINUTE), b = (status: string, more = {}) => ({ status, startsAt: at, completedAt: null, cancelledAt: null, payout: null, ...more }) as never;
  const list = (...a: Parameters<typeof choices>) => { const c = choices(...a); return c.about ? `${c.about}: ${c.reasons.join(' ')}` : c.why; };
  it('during the session only that the coach never came, from 15 minutes on', () => {
    for (const status of ['confirmed', 'in_session']) {
      expect(list(b(status), 'gamer', [], false, t(14.9))).toBe('early'); expect(list(b(status), 'gamer', [], false, t(15))).toBe('session: coach_no_show');
      expect(list(b(status), 'gamer', [], true, t(30))).toBe('here'); expect(list(b(status), 'coach', [], false, t(30))).toBe('early');
    }
  });
  it('after it, everything; a no-show only if they never came', () => {
    expect(list(b('pending_confirmation'), 'gamer', [], false, t(90))).toBe('session: coach_no_show ended_early not_coaching coach_behaviour not_as_listed technical other');
    expect(list(b('pending_confirmation'), 'gamer', [], true, t(90))).not.toContain('coach_no_show'); expect(list(b('pending_confirmation'), 'coach', [], true, t(90))).toBe('session: gamer_behaviour gamer_left other');
  });
  it('once it’s paid, only the payment, for 30 days, and only by someone whose money moved', () => {
    const done = b('completed', { completedAt: t(100), payout: 3960 }), end = +t(100) + 30 * DAY;
    expect(list(done, 'gamer', [], true, new Date(end - 1))).toBe('payment: wrong_amount charged_twice refund_missing other'); expect(list(done, 'coach', [], true, new Date(end - 1))).toBe('payment: payout_missing payout_wrong other'); expect(list(done, 'gamer', [], true, new Date(end))).toBe('closed');
    const cancelled = { cancelledAt: t(-300), payout: 0 }; expect(list(b('cancelled', cancelled), 'gamer', [], false, t(0))).toMatch(/^payment/); expect(list(b('cancelled', cancelled), 'coach', [], false, t(0))).toBe('closed');
    expect(paymentReportUntil(b('refunded'), 'gamer', [{ about: 'session', resolvedAt: t(0) }] as never)).toEqual(new Date(+at + 30 * DAY)); expect(list(b('expired'), 'gamer', [], false, t(0))).toBe('closed');
  });
});

describe('a report about the session', () => {
  it('holds the payment, tells both, and shows the other person only what was written', async () => {
    const id = await booked(); expect(await file(snapking, id)).toBe('done'); expect((await row(id)).status).toBe('disputed'); expect(await mails(id)).toEqual(['report_received coach', 'report_sent gamer']);
    const d = await one(id); expect(+d.respond_by - +d.created_at).toBe(48 * HOUR); expect(d.auto_refund_at).toBeNull();
    await sql()`update bookings set release_at = now() where id = ${id}`; await autoRelease(); expect(await confirmSession(snapking, id)).toBe(false); expect(await money(id)).toEqual({});
    expect(await getReports(vexa, id)).toEqual(await getReports(snapking, id)); expect(await getReports(mossy, id)).toEqual([]); expect(await file(vexa, id, 'other')).toBe('gone');
  });
  it('is one at a time, however many are sent at once, and beats or loses to a release cleanly', async () => {
    const id = await booked(); expect((await Promise.all([file(snapking, id), file(vexa, id, 'gamer_left'), file(snapking, id, 'other')])).filter((x) => x === 'done')).toHaveLength(1);
    const race = await booked({ more: { release_at: new Date(Date.now() - 1000) } }), [, filed] = await Promise.all([autoRelease(), file(snapking, race)]);
    expect((await row(race)).status).toBe(filed === 'done' ? 'disputed' : 'completed'); expect(await money(race)).toEqual(filed === 'done' ? {} : { payout: '3960 SGD' });
  });
  it('is refused for the wrong reason, the wrong person, or the wrong time', async () => {
    const id = await booked(); for (const [who, reason] of [[snapking, 'gamer_left'], [vexa, 'ended_early'], [snapking, 'charged_twice'], [snapking, 'nonsense'], [mossy, 'other']] as const) expect(await file(who, id, reason)).toBe('gone');
    expect((await row(id)).status).toBe('pending_confirmation'); expect(await file(snapking, await booked({ status: 'confirmed', more: { starts_at: new Date(Math.ceil(Date.now() / HOUR) * HOUR + 24 * HOUR) } }), 'coach_no_show')).toBe('gone');
  });
  it('takes one response in time, from the other person, and then the team has it', async () => {
    const id = await booked(); await file(snapking, id); expect(await respond(snapking, id, 'Me', [])).toBe('gone'); expect(await respond(mossy, id, 'Me', [])).toBe('gone');
    const both = await Promise.all([respond(vexa, id, 'We carried on by voice.', []), respond(vexa, id, 'Again', [])]); expect(both.sort()).toEqual(['done', 'gone']);
    expect(await one(id)).toMatchObject({ status: 'under_review' }); expect(await mails(id)).toContain('report_answered gamer');
    const late = await booked(); await file(vexa, late, 'gamer_left'); await expire(late); expect(await respond(snapking, late, 'Too late', [])).toBe('gone'); await closeResponses(); expect(await one(late)).toMatchObject({ status: 'under_review', response: null });
  });
});

describe('a coach who never came', () => {
  const noShow = async () => { const id = await booked(); expect(await file(snapking, id, 'coach_no_show')).toBe('done'); return id; };
  it('has 24 hours to respond; then the gamer gets everything back and it counts against the coach', async () => {
    const [old] = await sql()`select new_coach_until, new_coach_progress from coaches where id = ${vexa}`; await sql()`update coaches set new_coach_until = null, new_coach_progress = 3 where id = ${vexa}`;
    try {
      const id = await noShow(), d = await one(id); expect(+d.auto_refund_at - +d.created_at).toBe(24 * HOUR); await closeResponses(); expect((await row(id)).status).toBe('disputed');
      await expire(id); await Promise.all([closeResponses(), closeResponses()]); expect(await row(id)).toMatchObject({ status: 'refunded', gamer_refund: 4770, coach_payout: 0 }); expect(await money(id)).toEqual({ refund: '4770 SGD' });
      expect(await one(id)).toMatchObject({ status: 'resolved', outcome: 'refunded' }); expect((await sql()`select kind from coach_incidents where booking_id = ${id}`).map((r) => r.kind)).toEqual(['no_show']); expect((await sql()`select new_coach_progress as n from coaches where id = ${vexa}`)[0]!.n).toBe(0);
      expect((await mails(id)).filter((m) => /outcome|reset/.test(m))).toEqual(['new_coach_reset coach', 'report_outcome coach', 'report_outcome gamer']); await sendEmails(); const plain = (await sql()`select plain from standin.emails`).map((m) => m.plain).join('\n---\n');
      expect(plain).toContain('Vexa didn’t respond to your report in time, so S$47.70 is going back'); expect(plain).toContain('starts again from 0');
    } finally { await sql()`update coaches set new_coach_until = ${old!.new_coach_until}, new_coach_progress = ${old!.new_coach_progress} where id = ${vexa}`; }
  });
  it('who responds, or who did come by the call’s own record, is for a person to decide', async () => {
    const id = await noShow(); await respond(vexa, id, 'I was there.', []); await expire(id); await closeResponses(); expect((await row(id)).status).toBe('disputed');
    // The provider's message about the coach joining came after the report.
    const there = await noShow(), at = await start(there); await came(there, vexa, new Date(+at + MINUTE)); await expire(there); await closeResponses(); expect((await row(there)).status).toBe('disputed'); expect(await one(there)).toMatchObject({ status: 'under_review', auto_refund_at: null });
  });
  it('can be reported from inside the call, which closes it; not once they’ve come', async () => {
    const at = new Date(Math.floor(Date.now() / HOUR) * HOUR), then = new Date(+at + 20 * MINUTE), make = () => booked({ status: 'in_session', more: { starts_at: at, ended_at: null, release_at: null } });
    const id = await make(); await sql()`insert into calls (booking_id) values (${id})`; expect(await fileReport(snapking, id, 'coach_no_show', 'Not here', [], new Date(+at + 14 * MINUTE))).toBe('gone'); expect(await fileReport(snapking, id, 'coach_no_show', 'Not here', [], then)).toBe('done'); expect(await row(id)).toMatchObject({ status: 'disputed', ended_at: then });
    await sql()`delete from taken_hours where starts_at = ${at}`; const met = await make(); await came(met, vexa, at); expect(await fileReport(snapking, met, 'coach_no_show', 'Not here', [], then)).toBe('gone');
  });
});

describe('settling one', () => {
  const settle = (id: string, how: string, note: string | null = null) => sql()`select settle_dispute((select id from disputes where booking_id = ${id} and status <> 'resolved'), ${how}, ${note})`;
  it('pays the coach in full or splits a gamer’s no-show, to the last cent', async () => {
    const paid = await booked(); await file(snapking, paid); await settle(paid, 'paid', 'It went ahead by voice.'); expect(await money(paid)).toEqual({ payout: '3960 SGD' }); expect(await row(paid)).toMatchObject({ status: 'completed' }); expect(await postReview(snapking, paid, 3, null)).toBe(true); expect(await sql()`select 1 from coach_incidents where booking_id = ${paid}`).toHaveLength(0);
    const split = await booked(); await file(vexa, split, 'gamer_no_show'); await settle(split, 'split'); expect(await money(split)).toEqual({ refund: '2250 SGD', payout: '1980 SGD' }); expect((await row(split)).status).toBe('split'); expect(await sql()`select 1 from coach_incidents where booking_id = ${split}`).toHaveLength(0);
    const not = await booked(); await file(snapking, not); await expect(settle(not, 'split')).rejects.toThrow(/Only a report/); await settle(not, 'refunded'); expect((await sql()`select kind from coach_incidents where booking_id = ${not}`)[0]!.kind).toBe('dispute_upheld');
    await expect(sql()`select settle_dispute(${(await one(not)).id}, 'paid', null)`).rejects.toThrow(/already settled/); expect(await money(not)).toEqual({ refund: '4770 SGD' });
  });
});

describe('a payment problem', () => {
  it('stays between that person and Harbourly, and changes nothing else', async () => {
    const id = await booked(); await confirmSession(snapking, id); await sql()`delete from emails`; const pic = await ready(); expect(await file(snapking, id, 'charged_twice', [pic])).toBe('done');
    expect((await row(id)).status).toBe('completed'); expect(await mails(id)).toEqual(['report_sent gamer']); expect(await getReports(vexa, id)).toEqual([]); expect(await openFile(vexa, pic)).toBeNull(); expect((await getReports(snapking, id))[0]!.files).toHaveLength(1);
    expect(await one(id)).toMatchObject({ respond_by: null, auto_refund_at: null }); expect(await respond(vexa, id, 'x', [])).toBe('gone'); await expect(sql()`select settle_dispute(${(await one(id)).id}, 'refunded', null)`).rejects.toThrow(/about a payment/);
  });
});

describe('two payment problems', () => {
  it('can be open at once, one each, and neither shows', async () => {
    const id = await booked(); await confirmSession(snapking, id); expect(await file(snapking, id, 'charged_twice')).toBe('done'); expect(await file(vexa, id, 'payout_missing')).toBe('done'); expect(await file(vexa, id, 'other')).toBe('gone');
    for (const who of [snapking, vexa]) expect(await getReports(who, id)).toHaveLength(1);
    await expect(sql()`insert into disputes (booking_id, filed_by, about, reason, description) values (${id}, 'coach', 'payment', 'other', 'x')`).rejects.toThrow(/one_open_payment_report/);
  });
});

describe('evidence', () => {
  it('loses its hidden details, keeps to who may see it, and works once', async () => {
    const before = await photo(); expect((await sharp(before).metadata()).exif).toBeDefined(); const id = await ready(), [u] = await sql()`select * from uploads where id = ${id}`;
    const kept = await standInFiles().read(u!.path), meta = await sharp(kept).metadata(); expect(meta.format).toBe('jpeg'); expect(meta.exif).toBeUndefined(); expect(kept.includes('Harbour Phone')).toBe(false); expect(await standInFiles().size(`raw/${id}`)).toBeNull();
    expect(await openFile(vexa, id)).toBeNull(); const b = await booked(); expect(await file(snapking, b, 'technical', [id])).toBe('done'); expect(await openFile(vexa, id)).toMatch(/^\/test-files\/checked/); expect(await openFile(mossy, id)).toBeNull();
    expect((await readAs(vexa, (tx) => tx`select id from uploads where owner_id = ${snapking}`)).map((r) => r.id)).not.toContain(await ready());
    const again = await booked(); expect(await file(snapking, again, 'technical', [id])).toBe('files'); expect((await row(again)).status).toBe('pending_confirmation'); expect(await mails(again)).toEqual([]);
  });
  it('is refused when it isn’t yours, isn’t checked, or is one too many', async () => {
    const b = await booked(), six = await Promise.all(Array.from({ length: 6 }, () => ready())); expect(await file(snapking, b, 'other', [await ready(mossy)])).toBe('files'); expect(await file(snapking, b, 'other', [await sent(snapking, await photo())])).toBe('files'); expect(await file(snapking, b, 'other', ['x'])).toBe('files'); expect(await file(snapking, b, 'other', six)).toBe('files'); expect(await file(snapking, b, 'other', six.slice(1))).toBe('done');
  });
  it('is judged by what it is, not by its name', async () => {
    for (const [name, body] of [['page.jpg', Buffer.from('<html><script>1</script>')], ['draw.png', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')], ['cut.jpg', (await photo()).subarray(0, 60)]] as const) { const id = await sent(snapking, body, name); expect(await finishUpload(snapking, id)).toContain(`We couldn’t open ${name}`); expect(await openFile(snapking, id)).toBeNull(); expect(await file(snapking, await booked(), 'other', [id])).toBe('files'); await standInFiles().write(`raw/${id}`, body, 'image/jpeg'); await sql()`update uploads set created_at = now() - interval '25 hours' where id = ${id}`; await dropUnused(); expect(await standInFiles().size(`raw/${id}`)).toBeNull(); expect(await sql()`select 1 from uploads where id = ${id}`).toHaveLength(0); }
    const big = await sent(snapking, await photo(), 'big.png', 'image/png'); await standInFiles().write(`raw/${big}`, Buffer.alloc(LARGEST_FILE + 1), 'image/png'); expect(await finishUpload(snapking, big)).toBe('big.png is 10.1 MB. Files can be up to 10 MB.');   // said to be small, but wasn't
    expect(await cleaned(Buffer.from('%PDF-1.7 hello'))).toMatchObject({ mime: 'application/pdf' }); expect(await finishUpload(mossy, await sent(snapking, await photo()))).toContain('isn’t here'); expect(await openFile(snapking, 'nope')).toBeNull();
    expect(fileProblem('share-freeze.mov', 'video/quicktime', 9)).toBe('share-freeze.mov isn’t a JPG, PNG, WebP or PDF. For a video, paste a link to it in your description.'); expect(fileProblem('full-match.png', 'image/png', 14.2 * 1024 * 1024)).toBe('full-match.png is 14.2 MB. Files can be up to 10 MB.'); expect(fileProblem('a.png', 'image/png', LARGEST_FILE)).toBeNull(); expect(fileProblem('a.png', 'image/png', LARGEST_FILE + 1)).toContain('10.1 MB');
  });
  it('is thrown away after a day if it was never sent', async () => {
    const old = await ready(), used = await ready(), fresh = await ready(); await file(snapking, await booked(), 'other', [used]); await sql()`update uploads set created_at = now() - interval '25 hours' where id in ${sql()([old, used])}`; const [{ path }] = await sql()`select path from uploads where id = ${old}` as unknown as [{ path: string }];
    expect(await file(snapking, await booked(), 'other', [old])).toBe('files'); await dropUnused(); expect((await sql()`select id from uploads where id in ${sql()([old, used, fresh])}`).map((r) => r.id).sort()).toEqual([used, fresh].sort()); expect(await standInFiles().size(path)).toBeNull();
  });
  it('is swept up after, also at the address of a file already in use', async () => {
    const used = await ready(); await file(snapking, await booked(), 'other', [used]); await standInFiles().write(`raw/${used}`, Buffer.from('later'), 'image/png'); await dropUnused(); expect(await standInFiles().size(`raw/${used}`)).toBe(5);
    await sql()`update uploads set created_at = now() - interval '4 hours' where id = ${used}`; await dropUnused(); expect(await standInFiles().size(`raw/${used}`)).toBeNull(); expect(await openFile(snapking, used)).not.toBeNull();
  });
  it('is made smaller when it’s huge, the right way up', async () => {
    const huge = await sharp({ create: { width: 8000, height: 6000, channels: 3, background: '#2d6' } }).jpeg().withMetadata({ orientation: 6 }).toBuffer(), m = await sharp((await cleaned(huge))!.body).metadata(); expect(m.width * m.height).toBeLessThan(16.01e6); expect(m.width / m.height).toBeCloseTo(0.75, 2);
    const long = await sharp({ create: { width: 1080, height: 12000, channels: 3, background: '#2d6' } }).png().toBuffer(); expect((await sharp((await cleaned(long))!.body).metadata()).width).toBe(1080); expect(await cleaned(await sharp({ create: { width: 9000, height: 7000, channels: 3, background: '#2d6' } }).png().toBuffer())).toBeNull();
  });
  it('goes to Supabase Storage as it documents', () => pretend(({ path }) => {
    if (path.includes('/upload/sign/')) return [200, { url: '/object/upload/sign/evidence/raw/a?token=tok', token: 'tok' }];
    if (path.includes('/info/')) return path.includes('none') ? [404, { statusCode: '404', error: 'not_found', message: 'Object not found' }] : path.includes('down') ? [500, { statusCode: '500', error: 'x', message: 'x' }] : [200, { id: 'i', size: 123 }];
    if (path.startsWith('POST') && path.includes('/object/sign/')) return [200, { signedURL: '/object/sign/evidence/checked/a.jpg?token=t' }];
    return [200, path.startsWith('DELETE') ? [] : { Key: 'k', Id: 'i' }];
  }, async (port, asked) => {
    const f = supabaseFiles(`http://127.0.0.1:${port}`, 'sb_secret_x'); expect(await f.door('raw/a')).toBe(`http://127.0.0.1:${port}/storage/v1/object/upload/sign/evidence/raw/a?token=tok`); expect(asked[0]!.headers.apikey).toBe('sb_secret_x');
    expect(await f.size('raw/a')).toBe(123); expect(await f.size('raw/none')).toBeNull(); await expect(f.size('raw/down')).rejects.toThrow(); await f.write('checked/a.jpg', Buffer.from('x'), 'image/jpeg'); await f.remove(['raw/a']);
    expect(await f.link('checked/a.jpg')).toContain('/storage/v1/object/sign/evidence/checked/a.jpg?token=t'); expect(await f.link('checked/a.pdf', 'card statement.pdf')).toMatch(/download=card/);
  }));
  it('never pretends on the live site', () => { vi.stubEnv('VERCEL_ENV', 'production'); expect(() => standInFiles()).toThrow(/cannot run here/); vi.unstubAllEnvs(); });
});

describe('what people are told', () => {
  it('asks the gamer to respond to a coach’s report, on the dashboard, once', async () => {
    const id = await booked(); await file(vexa, id, 'gamer_left'); const at = async () => { const d = await getDashboard(snapking); return [d.todo.some((t) => t.kind === 'respond' && t.b.id === id), d.recent.some((r) => r.id === id), d.brandNew]; }; expect(await at()).toEqual([true, false, false]);
    await respond(snapking, id, 'I had to leave', []); expect((await at())[0]).toBe(false); expect((await getDashboard(snapking)).problems.some((p) => p.b.id === id)).toBe(false);
  });
  it('never shows a coach what the gamer paid or got back', async () => {
    const id = await booked(); await file(vexa, id, 'gamer_no_show'); await sql()`select settle_dispute((select id from disputes where booking_id = ${id}), 'refunded', 'They were there.')`; await sendEmails(); const coach = await sql()`select html, plain from standin.emails where recipient = 'vexa@example.com'`; expect(coach.length).toBeGreaterThan(0); expect(JSON.stringify(coach)).not.toMatch(/47\.70|2\.70/); expect(await getSession(vexa, 'coach', id)).toMatchObject({ refund: null, total: null });
  });
  it('drops an invitation that no longer makes sense', () => {
    const b = { id: 'x', status: 'disputed', startsAt: now(), movedFrom: null, game: 'G', coach: 'C', gamer: 'g', currency: { code: 'SGD', symbol: 'S$', minorDigits: 2, displayStep: 1, perSgd: 1 }, price: 1, total: 1, rate: 0.12, releaseAt: null, completedAt: null, reviewed: false, cancelledBy: null, refund: null, coachPayout: null };
    const say = (more = {}) => compose({ kind: 'report_received', data: { as: 'coach', path: '/p' }, zone: 'UTC', now: now(), b, report: { by: 'gamer', about: 'session', reason: 'coach_no_show', description: 'd', status: 'open', outcome: null, respondBy: new Date(Date.now() + HOUR), responded: false, note: null, ...more } });
    expect(say()!.lines.join()).toContain('refunded in full automatically'); expect(say({ responded: true })).toBeNull(); expect(say({ status: 'resolved' })).toBeNull(); expect(say({ respondBy: now() })).toBeNull();
  });
});
