import sharp from 'sharp';
import Stripe from 'stripe';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { approved, goodbye, newcomer } from '../test/coach';
import { pretend } from '../test/provider';
import { getCoaches, getHours, getProfileExtras } from './coaches';
import { db } from './db';
import { compose } from './emails';
import { getPayout, goLive, goLiveAll, lookAgain, lookAtPayout, nudge, openPayout, openPayoutDashboard, payoutAccountsNamed, payoutChanged } from './payouts';
import { finishProfile, getSetup, missing, saveAbout, saveCaptions, saveHours, savePrices } from './profile';
import { rangesOf, readHours, readPrice, typedPrice } from './profile-rules';
import { files } from './services/files';
import { standInFiles } from './services/files.standin';
import { moderation, sightengine } from './services/moderation';
import { payoutAccountsFor, stripePayoutAccounts, xenditPayoutAccounts, type Standing } from './services/payout-accounts';
import { pretendToCheck } from './services/payout-accounts.standin';
import { BadMessage } from './services/payments';
import { dropUnused, finishUpload, removePicture, startUpload } from './uploads';
import type { Public } from './evidence';

beforeAll(() => { process.env.TEST_LOGIN = '1'; });
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await goodbye(); await db().end(); });
const sql = () => db();
const coach = async (id: string) => (await sql()`select * from coaches where id = ${id}`)[0]!;
const mails = async (id: string) => (await sql()`select kind from emails where account_id = ${id} order by id`).map((m) => m.kind);
const says = (account: string, state: Standing | 'down') => sql()`update standin.payout_accounts set state = ${state} where id = ${account}`;
const picture = (color = '#2d6', width = 1300, height = 700) => sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();
async function add(who: string, kind: Public, body?: Buffer) {
  body ??= await picture(); const made = await startUpload(who, { kind, name: 'me.png', type: 'image/png', bytes: body.length }) as { id: string; problem?: string }; if (made.problem) return made.problem;
  await standInFiles().write(`raw/${made.id}`, body, 'image/png'); return await finishUpload(who, made.id) ?? made;
}
const about = { name: 'New Coach', bio: 'I coach duelists.', languages: ['English', 'Klingon'] };
async function profile(who: string, game: string) { await saveAbout(who, about); await saveHours(who, ['1-19-22']); await savePrices(who, { [game]: { price: '45', credentials: ['Coached a school team', ' '] } }); return finishProfile(who); }
async function pays(who: string, state: Standing = 'verified') { await openPayout(who); const account = (await coach(who)).payout_account as string; await says(account, state); await lookAtPayout(who); return account; }

describe('payouts', () => {
  it('makes one account however often it’s pressed, at the provider for that country', async () => {
    const { id } = await approved('PH'), all = await Promise.all([1, 2, 3].map(() => openPayout(id))); expect(all.filter(Boolean).length).toBeGreaterThan(0); expect(await openPayout(id)).toEqual({ emailed: true });
    expect(await getPayout(id)).toMatchObject({ provider: 'xendit', status: 'in_progress', submitted: false, account: `test_acct_${id}` }); expect(await sql()`select 1 from standin.payout_accounts where coach = ${id}`).toHaveLength(1);
  });
  it('isn’t open before the team has said yes', async () => { const { id } = await newcomer(); expect(await openPayout(id)).toBeNull(); await sql()`insert into coaches (id) values (${id})`; expect(await openPayout(id)).toBeNull(); expect((await coach(id)).payout_account).toBeNull(); });
  it('can be tried again when the provider didn’t answer', async () => {
    const { id } = await approved(); await sql()`update coaches set payout_started_at = now() where id = ${id}`; expect(await openPayout(id)).toBeNull(); await sql()`update coaches set payout_started_at = now() - interval '3 minutes' where id = ${id}`; expect(await openPayout(id)).toMatchObject({ url: expect.any(String) });
  });
  it('asks Xendit once: a lost answer goes to a person, a plain no can be tried again', async () => {
    const { id, username } = await approved('PH'), set = async (...a: string[]) => sql()`select team.set_payout_account(${username}${a.length ? sql()`, ${a[0]!}` : sql()``})`; const break_ = (e: Error) => { vi.stubEnv('XENDIT_SECRET_KEY', 'xnd'); return vi.spyOn(globalThis, 'fetch').mockImplementation(async () => { if (e instanceof TypeError) throw e; return Response.json({ error_code: 'NO' }, { status: 400 }); }); };
    const f = break_(new TypeError('timeout')); try { expect(await openPayout(id)).toEqual({ lost: true }); expect(await openPayout(id)).toBeNull(); await sql()`update coaches set payout_started_at = now() - interval '3 days' where id = ${id}`; expect(await openPayout(id)).toEqual({ lost: true }); expect(f).toHaveBeenCalledTimes(1); await set(); f.mockRestore(); break_(new Error('no')); await expect(openPayout(id)).rejects.toThrow(/400/); expect((await coach(id)).payout_started_at).toBeNull(); } finally { vi.restoreAllMocks(); vi.unstubAllEnvs(); }
    await set('acct_by_hand'); expect(await getPayout(id)).toMatchObject({ account: 'acct_by_hand', provider: 'xendit', status: 'in_progress' }); await expect(set('other')).rejects.toThrow(/already has/);
  });
  it('follows the provider: still to do, being checked, refused, through', async () => {
    const { id } = await approved(), account = await pays(id, 'unfinished'); expect(await getPayout(id)).toMatchObject({ status: 'in_progress', submitted: false }); expect(await openPayoutDashboard(id)).toBeNull();
    for (const [state, now] of [['checking', { status: 'in_progress', submitted: true }], ['failed', { status: 'failed', submitted: false }], ['verified', { status: 'verified', submitted: true }]] as const) { await says(account, state); await lookAtPayout(id); expect(await getPayout(id)).toMatchObject(now); }
    expect(await openPayoutDashboard(id)).toContain(account);
  });
  it('takes a signed message as a reason to look, and ignores an older answer', async () => {
    const { id } = await approved(); await openPayout(id); const account = (await coach(id)).payout_account, service = payoutAccountsNamed('test'), m = (await pretendToCheck(account, 'verified'))!;
    await expect(service.read(m.body, new Headers({ 'x-test-signature': 'no' }))).rejects.toThrow(BadMessage); expect(await service.read(m.body, new Headers(m.headers))).toBe(account); await payoutChanged(service, account); expect((await coach(id)).payout_status).toBe('verified');
    await sql()`update coaches set payout_checked_at = now() + interval '1 minute' where id = ${id}`; await says(account, 'failed'); await payoutChanged(service, account); expect((await coach(id)).payout_status).toBe('verified'); await expect(payoutChanged(service, 'acct_nobody')).rejects.toThrow(/don’t know/);
  });
  it('is looked at again every hour until it’s through, even when one can’t be', async () => {
    const a = await approved(), b = await approved(); for (const c of [a, b]) { const account = await pays(c.id, 'checking'); await says(account, c === a ? 'down' : 'verified'); } await lookAgain(); expect((await coach(b.id)).payout_status).toBe('in_progress');
    await sql()`update coaches set payout_checked_at = now() - interval '2 hours' where id in (${a.id}, ${b.id})`; await expect(lookAgain()).rejects.toThrow(/1 payout/); expect((await coach(b.id)).payout_status).toBe('verified'); expect((await coach(a.id)).payout_status).toBe('in_progress'); await lookAgain();
  });
  it('fixes the country and currency from then on', async () => {
    const { id } = await approved(), move = () => sql()`update accounts set country = 'MY', currency = 'MYR' where id = ${id}`; await openPayout(id); await expect(move()).rejects.toThrow(/fixed/); await sql()`update accounts set time_zone = 'Asia/Manila' where id = ${id}`;
    const b = await approved(); await savePrices(b.id, { [b.game]: { price: '45', credentials: [] } }); await expect(sql()`update accounts set currency = 'MYR' where id = ${b.id}`).rejects.toThrow(/fixed/); const c = await approved(); await sql()`update accounts set country = 'MY', currency = 'MYR' where id = ${c.id}`;
  });
});

describe('payouts, months later', () => {
  it('still looks once a day', async () => { const { id } = await approved(), account = await pays(id, 'checking'), seen = (ago: string) => sql()`update coaches set payout_started_at = now() - interval '70 days', payout_checked_at = now() - ${ago}::interval where id = ${id}`; await says(account, 'verified'); await seen('5 hours'); await lookAgain(); expect((await coach(id)).payout_status).toBe('in_progress'); await seen('25 hours'); await lookAgain(); expect((await coach(id)).payout_status).toBe('verified'); });
});

describe('the profile', () => {
  it('reads prices, hours and names', () => {
    const sgd = { code: 'SGD', symbol: 'S$', minorDigits: 2, displayStep: 1, perSgd: 1 }; for (const [typed, minor] of [['45', 4500], ['1,850.5', 185050], [' 45.05 ', 4505], ['45.005', null], ['-4', null], ['4e3', null], ['', null], ['abc', null]] as const) expect(readPrice(typed, sgd)).toBe(minor);
    expect(typedPrice(4550, sgd)).toBe('45.50'); expect(readPrice('12000', { ...sgd, minorDigits: 0 })).toBe(12000);
    expect(readHours(['1-22-24', '1-23-24', '7-1-2', '1-20-25', '2-5-5', 'x'])).toEqual([{ weekday: 1, hour: 22 }, { weekday: 1, hour: 23 }]); expect(rangesOf(readHours(['3-1-3', '3-8-9']), 3)).toEqual([{ from: 1, to: 3 }, { from: 8, to: 9 }]);
  });
  it('says what’s missing, step by step, and carries on where they left off', async () => {
    const { id, game } = await approved(), left = async () => missing((await getSetup(id))!); expect(await left()).toEqual(['about', 'hours', 'prices']); expect(await finishProfile(id)).toBe('about');
    expect(await saveAbout(id, { name: '', bio: ' ', languages: ['Klingon'] })).toEqual({ fields: { name: expect.any(String), bio: expect.any(String), languages: expect.any(String) } }); expect(await saveAbout(id, { ...about, name: 'Harbourly Team' })).toMatchObject({ fields: { name: expect.stringContaining('kept') } }); expect(await saveAbout(id, about)).toBeNull(); expect((await getSetup(id))!.languages).toEqual(['English']);
    expect(await saveHours(id, ['1-5-5'])).toMatchObject({ fields: { hours: expect.any(String) } }); await saveHours(id, ['1-19-22']); await saveHours(id, ['2-19-20']); expect((await getSetup(id))!.weekly).toEqual([{ weekday: 2, hour: 19 }]);
    const price = (p: string, credentials: string[] = []) => savePrices(id, { [game]: { price: p, credentials } }); for (const [typed, why] of [['', /at least one/], ['9.99', /lowest price for a session is S\$10.00/], ['1000.01', /highest/], ['ten', /numbers/]] as const) expect(await price(typed)).toMatchObject({ fields: { [`price-${game}`]: expect.stringMatching(why) } });
    expect(await price('45', ['x'.repeat(81)])).toMatchObject({ fields: { [`lines-${game}`]: expect.any(String) } }); expect(await price('45', ['One', '', 'Two', 'Three', 'Four'])).toBeNull(); expect((await getSetup(id))!.games).toMatchObject([{ price: 4500, credentials: ['One', 'Two', 'Three'] }]); expect(await left()).toEqual([]); expect(await finishProfile(id)).toBeNull(); expect((await getSetup(id))!.done).toBe(true);
  });
  it('is only for someone the team has let in, and only their own games', async () => {
    const { id } = await newcomer(), a = await approved(), b = await approved(); await sql()`insert into coaches (id) values (${id})`; expect(await saveAbout(id, about)).toBe('gone'); expect(await saveHours(id, ['1-1-2'])).toBe('gone'); expect(await finishProfile(id)).toBe('gone'); expect(await add(id, 'banner')).toMatch(/can’t change your profile/);
    await savePrices(a.id, { [a.game]: { price: '45', credentials: [] }, [b.game]: { price: '99', credentials: [] } }); expect((await getSetup(b.id))!.games[0]!.price).toBeNull();
  });
});

describe('pictures other people see', () => {
  const shows = async (path: string | null) => path !== null && await files('images').size(path) !== null;
  it('shows a photo once it has passed, cropped square, and drops the one before', async () => {
    const { id } = await newcomer(), photo = async () => (await sql()`select avatar_path from accounts where id = ${id}`)[0]!.avatar_path as string | null; await add(id, 'avatar'); const first = await photo(); expect(await sharp(await files('images').read(first!)).metadata()).toMatchObject({ format: 'webp', width: 512, height: 512 }); expect(await files().size(`raw/${first!.slice(7, -5)}`)).toBeNull();
    expect(await add(id, 'avatar', await picture('#f00'))).toBe('This photo can’t be used on Harbourly. Choose a different one.'); expect(await add(id, 'avatar', await picture('#00f'))).toMatch(/couldn’t check/); expect(await photo()).toBe(first); await add(id, 'avatar'); expect(await photo()).not.toBe(first); await vi.waitFor(async () => { await sql()`update uploads set created_at = now() - interval '2 days' where owner_id = ${id}`; await dropUnused(); expect(await shows(first)).toBe(false); }); expect(await shows(await photo())).toBe(true);
    const last = await photo(); await removePicture(id, 'avatar'); expect(await photo()).toBeNull(); await dropUnused(); expect(await shows(last)).toBe(false); expect(await sql()`select 1 from uploads where owner_id = ${id}`).toHaveLength(0);
  });
  it('asks for enough pixels, and opens nothing that isn’t a picture', async () => {
    const { id } = await approved(); expect(await add(id, 'avatar', await picture('#2d6', 255, 400))).toMatch(/at least 256 by 256/); expect(await add(id, 'banner', await picture('#2d6', 1199, 400))).toMatch(/at least 1200 pixels wide/); expect(await add(id, 'showcase', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toMatch(/couldn’t open/); expect(await add(id, 'banner')).toMatchObject({ id: expect.any(String) }); expect(await shows((await coach(id)).banner_path)).toBe(true);
    const hidden = await sharp({ create: { width: 300, height: 300, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 0 } } }).png().toBuffer(); await add(id, 'avatar', hidden); const [{ avatar_path }] = await sql()`select avatar_path from accounts where id = ${id}` as unknown as [{ avatar_path: string }]; expect((await sharp(await files('images').read(avatar_path)).stats()).channels[0]!.mean).toBeLessThan(20);
  });
  it('keeps up to five for the showcase, in order, with checked captions', async () => {
    const { id } = await approved(), pieces = async () => (await getSetup(id))!.showcase, r = await Promise.all([1, 2, 3, 4, 5, 6].map(() => add(id, 'showcase'))); expect(r.filter((x) => typeof x === 'string')).toEqual([expect.stringContaining('up to 5')]); const all = await pieces(); expect(all).toHaveLength(5);
    expect(await saveCaptions(id, { [all[0]!.id]: ' With  the team ', [all[1]!.id]: 'refuse-me' })).toMatchObject({ fields: { [`caption-${all[1]!.id}`]: expect.stringContaining('can’t be shown') } }); expect(await saveCaptions(id, { [all[0]!.id]: 'check-down' })).toMatchObject({ fields: { [`caption-${all[0]!.id}`]: expect.stringContaining('couldn’t check') } }); expect(await saveCaptions(id, { [all[0]!.id]: ' With  the team ', [all[1]!.id]: 'x'.repeat(81) })).toMatchObject({ fields: {} }); expect((await pieces()).map((p) => p.caption).join('')).toBe('');
    await saveCaptions(id, { [all[0]!.id]: ' With  the team ' }); const other = await approved(); await removePicture(other.id, 'showcase', all[0]!.id); await removePicture(id, 'showcase', all[1]!.id); expect((await pieces()).map((p) => p.id)).toEqual([0, 2, 3, 4].map((i) => all[i]!.id)); expect((await pieces())[0]!.caption).toBe('With the team'); await add(id, 'showcase'); expect(await pieces()).toHaveLength(5);
  });
});

describe('going live', () => {
  it('happens by itself after whichever step is last', async () => {
    const a = await approved(); await pays(a.id); expect((await coach(a.id)).status).toBe('approved'); await profile(a.id, a.game); expect(await Promise.all([goLive(a.id), goLive(a.id)])).toEqual(expect.arrayContaining([true, false])); expect(await mails(a.id)).toEqual(['application_approved', 'coach_live']);
    const b = await approved(); await profile(b.id, b.game); expect(await goLive(b.id)).toBe(false); await pays(b.id); expect((await coach(b.id)).status).toBe('live');
    const [seen] = await getCoaches(null, b.username); expect(seen).toMatchObject({ name: 'New Coach', isNew: true, languages: ['English'], games: [{ game: 'Valorant', price: 4500, credentials: ['Coached a school team'] }] }); expect((await getHours(null, [b.id])).get(b.id)!.weekly).toHaveLength(3); expect((await getProfileExtras(null, b.id, 1)).showcase).toEqual([]);
  });
  it('waits for every one of the conditions', async () => {
    const { id, game } = await approved(); await pays(id); await profile(id, game); const lacks = async (off: () => Promise<unknown>, on: () => Promise<unknown>) => { await off(); expect(await goLive(id)).toBe(false); await on(); };
    await lacks(() => sql()`update accounts set phone_verified_at = null where id = ${id}`, () => sql()`update accounts set phone_verified_at = now() where id = ${id}`); await lacks(() => sql()`update accounts set suspended_at = now() where id = ${id}`, () => sql()`update accounts set suspended_at = null where id = ${id}`);
    await lacks(() => sql()`update coaches set payout_status = 'failed' where id = ${id}`, () => sql()`update coaches set payout_status = 'verified' where id = ${id}`); await lacks(() => sql()`delete from availability where coach_id = ${id}`, () => saveHours(id, ['1-1-2'])); await lacks(() => sql()`update coach_games set price = null where id = ${game}`, () => sql()`update coach_games set price = 4500 where id = ${game}`); await lacks(() => sql()`update coaches set profile_done_at = null where id = ${id}`, () => finishProfile(id));
    await goLiveAll(); expect((await coach(id)).status).toBe('live');
  });
  it('reminds once, three days on, of what they can still do', async () => {
    const { id, game } = await approved(), waiting = await approved(), done = async () => { await nudge(); return (await sql()`select data from emails where account_id = ${id} and kind = 'still_to_finish'`).map((m) => m.data); }; await pays(waiting.id, 'checking'); await profile(waiting.id, waiting.game); await profile(id, game); expect(await done()).toEqual([]);
    await sql()`update coaches set approved_at = now() - interval '73 hours' where id in (${id}, ${waiting.id})`; const [data] = await done(); expect(data).toEqual({ path: '/coach/dashboard', left: 'payout' }); expect(await done()).toHaveLength(1); expect(await mails(waiting.id)).not.toContain('still_to_finish');
    const letter = (kind: string, data: Record<string, string>) => compose({ kind, data, zone: 'Asia/Singapore', now: new Date() }); expect(letter('still_to_finish', data as Record<string, string>)!.lines).toEqual([expect.any(String), 'Set up your payouts.']); expect(letter('coach_live', { path: '/coaches/x' })!.lines[1]).toContain('2 hours ahead');
  });
});

it('no stand-in on the live site', () => { vi.stubEnv('VERCEL_ENV', 'production'); for (const start of [() => payoutAccountsFor('stripe'), () => payoutAccountsFor('xendit'), () => payoutAccountsNamed('test'), moderation, () => files('images')]) expect(start).toThrow(); });

/** Answers the way we understand the providers' documents. It proves we ask and read as meant, not that the providers agree. */
describe('the real services, against a pretend provider', () => {
  it('Stripe', () => pretend(({ path }) => {
    const base = { id: 'acct_1', details_submitted: true, payouts_enabled: true, capabilities: { transfers: 'active' }, requirements: { currently_due: [], past_due: [], errors: [], disabled_reason: null } };
    if (path === 'POST /v1/accounts') return [200, base]; if (path === 'POST /v1/account_links') return [200, { url: 'https://connect.stripe.com/setup/1' }]; if (path.endsWith('/login_links')) return [200, { url: 'https://connect.stripe.com/express/1' }];
    const change = { acct_new: { details_submitted: false, payouts_enabled: false }, acct_due: { payouts_enabled: false, requirements: { ...base.requirements, currently_due: ['individual.id_number'] } }, acct_wait: { payouts_enabled: false }, acct_photo: { payouts_enabled: false, requirements: { ...base.requirements, errors: [{ code: 'verification_document_failed_copy' }] } }, acct_old: { requirements: { ...base.requirements, errors: [{ code: 'verification_document_expired' }] } }, acct_no: { requirements: { ...base.requirements, disabled_reason: 'rejected.fraud' } } }[path.split('/').at(-1)!];
    return [200, { ...base, ...change }];
  }, async (port, asked) => {
    const p = stripePayoutAccounts('sk_test_x', 'whsec_x', { host: '127.0.0.1', port, protocol: 'http' }); expect(await p.create({ coach: 'c1', email: 'a@example.com', country: 'SG', name: 'A B' })).toBe('acct_1'); expect(asked[0]!.headers['idempotency-key']).toBe('payout-account-c1'); expect(Object.fromEntries(new URLSearchParams(asked[0]!.body))).toMatchObject({ type: 'express', country: 'SG', 'capabilities[transfers][requested]': 'true', 'metadata[coach]': 'c1' });
    expect(await p.link('acct_1', 'https://app.example/coach/payout')).toBe('https://connect.stripe.com/setup/1'); expect(await p.dashboard('acct_1')).toBe('https://connect.stripe.com/express/1'); expect(await Promise.all(['acct_1', 'acct_new', 'acct_due', 'acct_wait', 'acct_photo', 'acct_old', 'acct_no'].map(p.look))).toEqual(['verified', 'unfinished', 'unfinished', 'checking', 'failed', 'verified', 'failed']);
    const send = (type: string, secret = 'whsec_x') => { const body = JSON.stringify({ id: 'evt_1', object: 'event', type, account: 'acct_1', data: { object: {} } }); return p.read(body, new Headers({ 'stripe-signature': Stripe.webhooks.generateTestHeaderString({ payload: body, secret }) })); }; expect(await send('account.updated')).toBe('acct_1'); expect(await send('payout.paid')).toBeNull(); await expect(send('account.updated', 'whsec_no')).rejects.toThrow(BadMessage);
  }));
  it('Xendit', () => pretend(({ path }) => (path === 'POST /v2/accounts' ? [200, { id: 'x1', status: 'INVITED' }] : path.endsWith('/none') ? [404, { error_code: 'DATA_NOT_FOUND' }] : [200, { id: 'x', status: path.split('/').at(-1) }]), async (port, asked) => {
    const p = xenditPayoutAccounts('xnd', `http://127.0.0.1:${port}`); expect(await p.create({ coach: 'c1', email: 'a@example.com', country: 'PH', name: 'A B' })).toBe('x1'); expect(JSON.parse(asked[0]!.body)).toEqual({ email: 'a@example.com', type: 'MANAGED', public_profile: { business_name: 'A B' } }); expect(await p.link('x1', '')).toBeNull();
    expect(await Promise.all(['INVITED', 'AWAITING_DOCS', 'PENDING_VERIFICATION', 'LIVE', 'SUSPENDED'].map(p.look))).toEqual(['unfinished', 'unfinished', 'checking', 'verified', 'failed']); await expect(p.look('WHATEVER')).rejects.toThrow(/don't know/); await expect(p.look('none')).rejects.toThrow(/404/); await expect(p.read('{}', new Headers())).rejects.toThrow(BadMessage);
  }));
  it('the image check: unsure is no, and a missing answer is never a yes', async () => {
    const fine = { status: 'success', nudity: { sexual_activity: 0.01, sexual_display: 0.01, erotica: 0.01, very_suggestive: 0.1 }, offensive: { nazi: 0.01, supremacist: 0.01, terrorist: 0.01, asian_swastika: 0.99 }, gore: { prob: 0.01 } }; let answer: [number, object] = [200, fine];
    await pretend(() => answer, async (port, asked) => {
      const m = sightengine('u', 's', `http://127.0.0.1:${port}`), look = (a: object, status = 200) => { answer = [status, a]; return m.image(Buffer.from('x')); }; expect(await look(fine)).toBe(true); expect(asked[0]!.body).toContain('nudity-2.1,offensive-2.0,gore-2.0'); expect(await look({ ...fine, gore: { prob: 0.4 } })).toBe(false); expect(await look({ ...fine, nudity: { ...fine.nudity, erotica: 0.9 } })).toBe(false);
      for (const broken of [{ ...fine, gore: undefined }, { ...fine, offensive: { nazi: 0.01 } }, { ...fine, gore: { prob: 'low' } }, { status: 'failure', error: { message: 'usage limit' } }]) await expect(look(broken)).rejects.toThrow(); await expect(look(fine, 500)).rejects.toThrow();
      const words = { sexual: 0.01, discriminatory: 0.01, insulting: 0.01, violent: 0.01, toxic: 0.01 }; answer = [200, { status: 'success', moderation_classes: words }]; expect(await m.text('With the team')).toBe(true); answer = [200, { status: 'success', moderation_classes: { ...words, toxic: 0.8 } }]; expect(await m.text('x')).toBe(false); answer = [200, { status: 'success' }]; await expect(m.text('x')).rejects.toThrow();
    });
  });
});
