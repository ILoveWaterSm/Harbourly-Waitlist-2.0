import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { db } from './db';
import { allowed, forget } from './limits';
import { claimLink, emailLink, linkState } from './links';
import { safeNext } from './next';
import { isAdult, passwordProblem, readBirthday, readEmail, readName, readPhone, readUsername } from './people';
import { auth, supabaseAuth } from './services/auth';
import { standInAuth } from './services/auth.standin';
import { phone, twilioPhone } from './services/phone';
import { standInPhone } from './services/phone.standin';

afterAll(() => db().end());
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('what people type', () => {
  it('emails', () => {
    expect(readEmail(' Sam@Example.COM ')).toBe('sam@example.com');
    for (const bad of ['', 'sam', 'sam@', 'sam@example', 'a b@example.com', 'a@b@example.com', 'a@example.com>', null, 'x'.repeat(260) + '@example.com']) expect(readEmail(bad)).toBeNull();
  });
  it('passwords', () => {
    for (const good of ['three quiet harbours', 'ñandú-ñandú-7', 'x9$Lm2!pQw']) expect(passwordProblem(good, 'sam@example.com')).toBeNull();
    for (const bad of ['', 'ninechars', 'password123', 'aaaaaaaaaaaa', '1234567890', 'samanthalee1', 'x9$Lm'.repeat(20), null]) expect(passwordProblem(bad, 'samanthalee@example.com')).toBeTruthy();
  });
  it('phone numbers', () => {
    expect(readPhone('9123 4567', '+65')).toBe('+6591234567');
    expect(readPhone('012-345 6789', '+60')).toBe('+60123456789');
    expect(readPhone('+44 7700 900123', '+65')).toBe('+447700900123');
    for (const bad of ['', 'call me', '12', '+0123456789', '+1234567890123456', '9123 4567; drop']) expect(readPhone(bad, '+65')).toBeNull();
  });
  it('usernames, names', () => {
    expect(readUsername('@SnapKing')).toEqual({ username: 'snapking' });
    for (const bad of ['', 'ab', '.dot', 'dot.', 'has space', 'x'.repeat(21), 'harbourly', 'support', 'harbourly_team', 'sn\u0430pking']) expect(readUsername(bad)).toHaveProperty('problem');
    expect(readName('  Nur  Aisyah ')).toBe('Nur Aisyah'); expect(readName('Nguyễn')).toBe('Nguyễn'); expect(readName("O'Brien")).toBe("O'Brien");
    for (const bad of ['', '123', '<b>', 'a\u202Eb', 'x'.repeat(51)]) expect(readName(bad)).toBeNull();
  });
  it('birthdays and turning 18, on the day, where they live', () => {
    const now = new Date('2026-12-23T17:00:00Z');   // already the 24th in Singapore
    expect(readBirthday('24', '12', '2008', now)).toBe('2008-12-24');
    for (const [d, m, y] of [['31', '2', '2000'], ['', '1', '2000'], ['1', '13', '2000'], ['1', '1', '1890'], ['1', '1', '2027'], ['1', '1', '08'], ['1e1', '1', '2000']]) expect(readBirthday(d, m, y, now)).toBeNull();
    expect(isAdult('2008-12-24', 'Asia/Singapore', now)).toBe(true); expect(isAdult('2008-12-24', 'UTC', now)).toBe(false); expect(isAdult('2008-12-25', 'Asia/Singapore', now)).toBe(false);
    expect(isAdult('2008-02-29', 'UTC', new Date('2026-02-28T12:00Z'))).toBe(false); expect(isAdult('2008-02-29', 'UTC', new Date('2026-03-01T00:00Z'))).toBe(true);
  });
});

it('only pages on this site can follow a login', () => {
  for (const good of ['/dashboard', '/coaches/kairo.gg/book?game=valorant&at=2026-10-07T12:00Z', '/sessions/1#chat', '/loginx']) expect(safeNext(good)).toBe(good);
  for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', '\\/evil.example', '/\t/evil.example', '/.//evil.example', '/x/..//evil.example', 'dashboard', '', '/', '/login?next=/x', '/signup/details', '/logout', '/auth/callback?code=1', '/terms/accept', null, ['/a'], '/' + 'x'.repeat(600)])
    expect(safeNext(bad), String(bad)).toBeNull();
});

describe('limits and links', () => {
  it('counts exactly, even when tries arrive together, and starts again after the wait', async () => {
    const t: ['loginHere', string] = ['loginHere', 'me' + Math.random()];
    expect((await Promise.all(Array.from({ length: 20 }, () => allowed(t)))).filter(Boolean)).toHaveLength(5);
    await db()`update attempts set resets_at = now() - interval '1 second'`;
    expect(await allowed(t)).toBe(true);
    await forget(t); expect(await db()`select 1 from attempts where key like 'loginHere:%' and count > 0 and resets_at > now()`).toHaveLength(0);
  });
  it('a link is used by one of two clicks, and a newer one replaces it', async () => {
    const [u] = await db()<{ id: string }[]>`insert into auth.users (email) values (${Math.random() + '@example.com'}) returning id`;
    const token = async () => new URL((await db()`select data->>'path' as path from emails where account_id = ${u!.id} order by id desc limit 1`)[0]!.path, 'http://x').searchParams.get('token')!;
    await emailLink(u!.id, 'reset'); const first = await token(); await emailLink(u!.id, 'reset'); const second = await token();
    expect(await linkState(first, 'reset')).toBe('bad'); expect(await linkState(second, 'verify')).toBe('bad'); expect(await linkState(second, 'reset')).toBe('good');
    expect((await Promise.all([claimLink(second, 'reset'), claimLink(second, 'reset')])).filter(Boolean)).toHaveLength(1);
    expect(await linkState(second, 'reset')).toBe('used');
  });
  it('the database itself refuses anyone under 18, and hides sign-in tables', async () => {
    await expect(db()`update accounts set date_of_birth = now() - interval '17 years' where username = 'snapking'`).rejects.toThrow(/18 and over/);
    for (const t of ['sessions', 'auth_links', 'phone_checks', 'attempts']) await expect(db().begin(async (tx) => { await tx.unsafe('set local role authenticated'); await tx.unsafe(`select * from ${t}`); })).rejects.toThrow(/permission denied/);
  });
});

describe('stand-ins', () => {
  it('refuse on the live site, and anywhere not marked for testing', () => {
    for (const env of [{ VERCEL_ENV: 'production', TEST_LOGIN: '1', NODE_ENV: 'development' }, { VERCEL_ENV: '', TEST_LOGIN: '', NODE_ENV: 'production' }]) {
      for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
      for (const start of [standInAuth, standInPhone, () => auth('1.1.1.1'), phone]) expect(start).toThrow();
    }
  });
  it('half-set keys are an error, not a stand-in', () => {
    vi.stubEnv('TEST_LOGIN', '1'); vi.stubEnv('SUPABASE_URL', 'https://x.supabase.co');
    expect(() => auth('1.1.1.1')).toThrow(/SUPABASE_SECRET_KEY missing/);
  });
});

/** Answers the way the providers document. It proves we ask and read correctly, not that the providers agree. */
describe('the real services, against a pretend provider', () => {
  it('Supabase Auth', async () => {
    const asked: { path: string; body: any; headers: IncomingMessage['headers'] }[] = [];
    const id = '11111111-1111-4111-8111-111111111111', user = { id, aud: 'authenticated', email: 'a@example.com', app_metadata: {}, user_metadata: {}, created_at: '' };
    const session = { access_token: 'a.b.c', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user };
    const server = createServer(async (req, res) => {
      let raw = ''; for await (const part of req) raw += part;
      const body = raw ? JSON.parse(raw) : {}; asked.push({ path: `${req.method} ${req.url}`, body, headers: req.headers });
      const say = (status: number, x?: object) => { res.writeHead(status, { 'content-type': 'application/json', 'x-supabase-api-version': '2024-01-01' }); res.end(x && JSON.stringify(x)); };
      if (req.url!.startsWith('/auth/v1/logout')) return say(204);
      if (body.email === 'taken@example.com') return say(422, { code: 'email_exists', message: 'x' });
      if (body.password === 'weak') return say(422, { code: 'weak_password', message: 'x', weak_password: { reasons: ['pwned'] } });
      if (body.password === 'wrong') return say(400, { code: 'invalid_credentials', message: 'x' });
      if (body.email === 'new@example.com' && req.url!.includes('token')) return say(400, { code: 'email_not_confirmed', message: 'x' });
      if (body.auth_code === 'old') return say(404, { code: 'flow_state_not_found', message: 'x' });
      if (body.password === 'down') return say(500, { code: 'unexpected_failure', message: 'x' });
      say(200, req.url!.includes('/token') ? session : user);
    }).listen(0);
    await new Promise((r) => server.once('listening', r));
    try {
      const a = supabaseAuth(`http://127.0.0.1:${(server.address() as AddressInfo).port}`, 'sb_secret_test', '203.0.113.9');
      expect(await a.createUser('a@example.com', 'good')).toEqual({ id });
      expect(asked[0]).toMatchObject({ path: 'POST /auth/v1/admin/users', body: { email_confirm: false } });
      expect(asked[0]!.headers['sb-forwarded-for']).toBe('203.0.113.9'); expect(asked[0]!.headers.apikey).toBe('sb_secret_test');
      expect(await a.createUser('taken@example.com', 'good')).toBe('taken');
      expect(await a.createUser('a@example.com', 'weak')).toBe('weak');
      expect(await a.checkPassword('a@example.com', 'good')).toBe('ok');
      expect(asked.at(-1)!.path).toMatch(/POST \/auth\/v1\/logout\?scope=local/);
      expect(await a.checkPassword('a@example.com', 'wrong')).toBeNull();
      expect(await a.checkPassword('new@example.com', 'good')).toBe('unverified');
      await expect(a.checkPassword('a@example.com', 'down')).rejects.toBeTruthy();
      expect(await a.setPassword(id, 'good')).toBe('ok'); expect(asked.at(-1)!.path).toBe(`PUT /auth/v1/admin/users/${id}`);
      await a.confirmEmail(id); expect(asked.at(-1)!.body).toEqual({ email_confirm: true });
      const trip = await a.startGoogle('https://app.example/auth/callback'), url = new URL(trip.url);
      expect(url.pathname).toBe('/auth/v1/authorize'); expect(url.searchParams.get('provider')).toBe('google'); expect(url.searchParams.get('code_challenge')).toBeTruthy();
      expect(url.searchParams.get('redirect_to')).toMatch(/^https:\/\/app\.example\/auth\/callback/);
      expect(await a.finishGoogle('fresh', trip.verifier)).toEqual({ id });
      const sent = asked.find((x) => x.path.includes('grant_type=pkce'))!.body;
      expect(sent.auth_code).toBe('fresh'); expect(createHash('sha256').update(sent.code_verifier).digest('base64url')).toBe(url.searchParams.get('code_challenge'));
      expect(await a.finishGoogle('old', trip.verifier)).toBeNull();
    } finally { server.close(); }
  });
  it('Twilio Verify', async () => {
    const fake = vi.fn<typeof fetch>(); vi.stubGlobal('fetch', fake);
    const next = (status: number, body: object) => fake.mockResolvedValueOnce(Response.json(body, { status }));
    const p = twilioPhone('VAx', 'SKx', 'secret');
    next(201, { status: 'pending' }); expect(await p.sendCode('+6591234567')).toBe('sent');
    const [url, init] = fake.mock.calls[0]!;
    expect(url).toBe('https://verify.twilio.com/v2/Services/VAx/Verifications'); expect(String(init!.body)).toBe('To=%2B6591234567&Channel=sms');
    next(400, { code: 60205 }); expect(await p.sendCode('+6561234567')).toBe('refused');
    next(429, { code: 60203 }); expect(await p.sendCode('+6591234567')).toBe('wait');
    next(401, { code: 20003 }); await expect(p.sendCode('+6591234567')).rejects.toThrow(/401/);
    next(201, { status: 'approved', valid: true }); expect(await p.checkCode('+6591234567', '123456')).toBe('right');
    next(201, { status: 'pending', valid: false }); expect(await p.checkCode('+6591234567', '000000')).toBe('wrong');
    next(404, { code: 20404 }); expect(await p.checkCode('+6591234567', '123456')).toBe('expired');
    next(429, { code: 60202 }); expect(await p.checkCode('+6591234567', '123456')).toBe('wait');
  });
});
