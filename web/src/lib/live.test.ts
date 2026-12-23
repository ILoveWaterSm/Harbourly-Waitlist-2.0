import { createHash } from 'node:crypto';
import { AccessToken, TokenVerifier } from 'livekit-server-sdk';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/calls/[provider]/route';
import { pretend } from '../test/provider';
import { cancelBooking } from './manage';
import { db, readAs } from './db';
import { closeCalls, comingsOf, ending, endSessions, enter, getLive, hasCome, say, startSessions, takeCallMessage, type Visit } from './live';
import { BadCallMessage, calls, livekitCalls } from './services/calls';
import { standInCalls } from './services/calls.standin';
import { endReminder, HOUR, MINUTE } from './time';

beforeAll(() => { process.env.TEST_LOGIN = '1'; });
afterEach(() => vi.unstubAllEnvs());
afterAll(() => db().end());
const sql = () => db(), idOf = async (u: string) => (await sql()`select id from accounts where username = ${u}`)[0]!.id as string;
const [snapking, mossy, vexa] = await Promise.all(['snapking', 'mossy', 'vexa'].map(idOf)) as [string, string, string];

/** A paid booking starting at the next full hour, or `hours` after it. Times inside it are given in minutes from its start. */
async function booked(hours = 0) {
  const start = new Date((Math.floor(Date.now() / HOUR) + 1 + hours) * HOUR);
  await sql()`delete from taken_hours where coach_id = ${vexa} and starts_at = ${start}`;
  const [b] = await sql()`insert into bookings (coach_id, gamer_id, game_id, starts_at, status, currency, price, platform_fee, hold_expires_at, confirmed_at)
    values (${vexa}, ${snapking}, 'valorant', ${start}, 'confirmed', 'SGD', 4500, 270, now(), now()) returning id`;
  await sql()`insert into payments (booking_id, provider, provider_ref, provider_charge, status, amount, currency, paid_at) values (${b!.id}, 'test', ${'ref_' + b!.id}, ${'ch_' + b!.id}, 'paid', 4770, 'SGD', now())`;
  return { id: b!.id as string, start, at: (min: number) => new Date(start.getTime() + min * MINUTE) };
}
const row = async (id: string) => (await sql()`select * from bookings where id = ${id}`)[0]!;
const visits = (id: string) => sql()`select visit, joined_at, left_at, how from attendance where booking_id = ${id} order by joined_at`;
const joined = (room: string, who: string, visit: string, at: Date) => takeCallMessage({ about: 'joined', room, who, visit, at });
const left = (room: string, who: string, visit: string, from: Date, at: Date, how: 'left' | 'dropped' | 'switched' = 'left') => takeCallMessage({ about: 'left', room, who, visit, joined: from, at, how });
const key = () => crypto.randomUUID();

describe('who may be in the room, and when', () => {
  it('opens 10 minutes before the start and shuts at the end, for its two people only', async () => {
    const { id, at } = await booked();
    for (const [min, open] of [[-10.1, false], [-10, true], [0, true], [59.9, true], [60, false]] as const) expect(!!await enter(snapking, 'snapking', id, at(min)), String(min)).toBe(open);
    expect(await enter(vexa, 'vexa', id, at(0))).toMatchObject({ service: 'test' });
    expect(await enter(mossy, 'mossy', id, at(0))).toBeNull(); expect(await getLive(mossy, id, at(0))).toBeNull(); expect(await say(mossy, id, key(), 'hi', at(0))).toBe(false);
    expect(await readAs(mossy, (tx) => tx`select * from attendance where booking_id = ${id}`)).toHaveLength(0);
    expect(await cancelBooking(vexa, id, 'refunded')).toBe('done'); expect(await enter(snapking, 'snapking', id, at(-5))).toBeNull(); expect(await say(snapking, id, key(), 'hi', at(-5))).toBe(false);
  });
});

describe('attendance comes from the provider’s messages', () => {
  it('one row per visit, whatever order they come in, however often', async () => {
    const { id, at } = await booked();
    await left(id, vexa, 'v1' + id, at(1), at(20), 'dropped'); await joined(id, vexa, 'v1' + id, at(1)); await joined(id, vexa, 'v1' + id, at(1)); await left(id, vexa, 'v1' + id, at(1), at(20), 'dropped');
    await joined(id, snapking, 's1' + id, at(2)); await joined(id, mossy, 'm1' + id, at(3));                    // mossy isn't in this booking
    expect(await visits(id)).toMatchObject([{ joined_at: at(1), left_at: at(20), how: 'dropped' }, { joined_at: at(2), left_at: null }]);
    await takeCallMessage({ about: 'over', room: id, at: at(60) }); expect((await visits(id))[1]).toMatchObject({ left_at: at(60), how: 'closed' }); expect((await visits(id))[0]!.how).toBe('dropped');
    await takeCallMessage({ about: 'over', room: 'not-ours', at: at(60) });
  });
  it('joining starts the session, but waiting before the start leaves it cancellable', async () => {
    const a = await booked(), b = await booked(1);
    await joined(a.id, vexa, 'a' + a.id, a.at(-5)); expect((await row(a.id)).status).toBe('confirmed');
    await joined(b.id, vexa, 'a' + b.id, b.at(0)); expect((await row(b.id)).status).toBe('in_session');
    await sql()`delete from taken_hours where coach_id = ${vexa} and starts_at = ${a.at(-60)}`; await sql()`update bookings set starts_at = ${a.at(-60)} where id = ${a.id}`; await startSessions(); expect((await row(a.id)).status).toBe('in_session');
  });
  it('a no-show is someone who was never there after the start', () => {
    const start = new Date('2026-10-07T12:00:00Z'), t = (m: number) => new Date(start.getTime() + m * MINUTE), v = (from: number, to: number | null, more: Partial<Visit> = {}): Visit => ({ mine: false, joined: t(from), left: to === null ? null : t(to), how: to === null ? null : 'left', ...more });
    expect(hasCome([], start)).toBe(false); expect(hasCome([v(-8, -2)], start)).toBe(false); expect(hasCome([v(-8, null)], start)).toBe(true); expect(hasCome([v(-8, 1)], start)).toBe(true); expect(hasCome([v(1, null, { mine: true })], start)).toBe(false);
    // Changing device, or an old connection found dead after the new one began, isn't leaving.
    expect(comingsOf([v(1, 5, { how: 'switched' }), v(5, 9, { how: 'dropped' }), v(8, null), v(2, 3, { mine: true, how: 'dropped' })]).map((c) => [c.mine, c.what])).toEqual([[false, 'joined'], [true, 'joined'], [true, 'dropped']]);
  });
});

describe('chat', () => {
  it('keeps a message sent twice once, in order, and only gives what’s new', async () => {
    const { id, at } = await booked(), k = key();
    expect(await say(snapking, id, k, 'one', at(-9))).toBe(true); await say(snapking, id, k, 'one', at(-9)); await Promise.all([say(vexa, id, key(), 'two', at(1)), say(snapking, id, key(), 'three', at(1))]);
    const all = (await getLive(vexa, id, at(2)))!.said; expect(all).toHaveLength(3); expect(all[0]).toMatchObject({ body: 'one', mine: false });
    expect((await getLive(vexa, id, at(2), all[1]!.id))!.said).toHaveLength(1);
    expect(await say(snapking, id, key(), 'late', at(60))).toBe(false);
  });
});

describe('ending', () => {
  it('takes both, and can be withdrawn or turned down', async () => {
    const { id, at } = await booked();
    await ending(snapking, id, 'ask', at(-1)); expect((await row(id)).end_requested_by).toBeNull();                // not before the start
    await ending(snapking, id, 'ask', at(30)); await ending(snapking, id, 'ask', at(30)); await ending(snapking, id, 'agree', at(30)); await ending(mossy, id, 'agree', at(30));
    expect(await getLive(vexa, id, at(30))).toMatchObject({ endAsked: 'them', status: 'confirmed' }); expect(await getLive(snapking, id, at(30))).toMatchObject({ endAsked: 'me' });
    await ending(vexa, id, 'keep', at(31)); expect((await row(id)).end_requested_by).toBeNull();
    await ending(snapking, id, 'ask', at(32)); await ending(vexa, id, 'withdraw', at(32)); expect((await row(id)).end_requested_by).toBe(snapking);   // only their own
    await ending(snapking, id, 'withdraw', at(33)); await ending(vexa, id, 'agree', at(33)); expect((await row(id)).status).toBe('confirmed');         // agreed too late
    await ending(snapking, id, 'ask', at(42)); await ending(vexa, id, 'agree', at(43));
    expect(await row(id)).toMatchObject({ status: 'pending_confirmation', ended_at: at(43), release_at: new Date(at(43).getTime() + 72 * HOUR), end_requested_by: null });
    await endSessions({ id, now: at(61) }); expect((await row(id)).ended_at).toEqual(at(43));
    expect(await sql()`select 1 from emails where dedupe_key = ${'session_ended:' + id}`).toHaveLength(1);
  });
  it('both asking at once ends it once', async () => {
    const { id, at } = await booked(); await Promise.all([ending(snapking, id, 'ask', at(30)), ending(vexa, id, 'ask', at(30))]); expect((await row(id)).status).toBe('pending_confirmation');
  });
  it('happens by itself at the hour, for whoever looks first', async () => {
    const { id, at } = await booked(); expect((await getLive(snapking, id, at(59.99)))!.status).toBe('confirmed');
    expect((await getLive(snapking, id, at(60)))!.status).toBe('pending_confirmation'); expect((await row(id)).ended_at).toEqual(at(60));
  });
  it('shuts the call, and tries again if the provider is down', async () => {
    const { id, at } = await booked(); await enter(snapking, 'snapking', id, at(1)); await joined(id, snapking, 'c' + id, at(1)); await closeCalls();
    const open = async () => (await sql()`select closed_at is null as open from calls where booking_id = ${id}`)[0]!.open; expect(await open()).toBe(true);
    await endSessions({ id, now: at(60) });
    await pretend(() => [503, {}], async (port) => { for (const [k, v] of [['URL', `ws://127.0.0.1:${port}`], ['API_KEY', 'k'], ['API_SECRET', 's'.repeat(32)]]) vi.stubEnv('LIVEKIT_' + k, v); await expect(closeCalls()).rejects.toThrow(); });
    expect(await open()).toBe(true); vi.unstubAllEnvs(); await closeCalls(); expect(await open()).toBe(false); expect((await visits(id))[0]!.how).toBe('closed');
  });
  it('reminds at 10, 5 and 1 minutes, for a minute each', () => {
    const start = new Date('2026-10-07T12:00:00Z'), at = (min: number) => endReminder(new Date(start.getTime() + min * MINUTE), start);
    expect([0, 49.9, 50, 50.9, 51, 55, 55.9, 56, 59, 59.9, 60].map(at)).toEqual([null, null, 10, 10, null, 5, 5, null, 1, 1, null]);
  });
});

describe('LiveKit', () => {
  const secret = 'a-secret-of-at-least-32-characters', real = (url = 'wss://x.livekit.cloud') => livekitCalls(url, 'key', secret);
  /** The way LiveKit signs: a token in Authorization holding the body's hash. */
  const signed = async (body: object, by = secret) => { const text = JSON.stringify(body), t = new AccessToken('key', by); t.sha256 = createHash('sha256').update(text).digest('base64'); return [text, new Headers({ authorization: await t.toJwt() })] as const; };
  it('a ticket opens one room, for one person, for minutes', async () => {
    const t = await real().ticket({ room: 'r1', who: 'w1', name: 'snapking', until: new Date(Date.now() + HOUR) }), c = await new TokenVerifier('key', secret).verify(t.token);
    expect(c).toMatchObject({ sub: 'w1', video: { roomJoin: true, room: 'r1', canPublishSources: ['microphone', 'camera', 'screen_share'] } }); expect(c.video).not.toHaveProperty('roomAdmin');
    expect(c.exp! - Date.now() / 1000).toBeLessThanOrEqual(301);
  });
  it('reads joins and leaves, and refuses anything unsigned or changed', async () => {
    const participant = { sid: 'PA_1', identity: 'w1', joinedAt: '1791374400' }, base = { room: { name: 'r1' }, participant, id: 'EV_1', createdAt: '1791374460' };
    expect(await real().read(...await signed({ event: 'participant_joined', ...base }))).toEqual({ about: 'joined', room: 'r1', who: 'w1', visit: 'PA_1', at: new Date(1791374400_000) });
    for (const [disconnectReason, how] of [['CLIENT_INITIATED', 'left'], ['DUPLICATE_IDENTITY', 'switched'], ['ROOM_DELETED', 'closed'], ['SIGNAL_CLOSE', 'dropped'], [undefined, 'dropped']] as const)
      expect(await real().read(...await signed({ event: 'participant_left', ...base, participant: { ...participant, disconnectReason } }))).toMatchObject({ about: 'left', how, at: new Date(1791374460_000) });
    expect(await real().read(...await signed({ event: 'room_finished', ...base }))).toMatchObject({ about: 'over', room: 'r1' }); expect(await real().read(...await signed({ event: 'track_published', ...base }))).toBeNull();
    const [body, headers] = await signed({ event: 'room_finished', ...base }); await expect(real().read(body.replace('r1', 'r2'), headers)).rejects.toThrow(BadCallMessage); await expect(real().read(body, new Headers())).rejects.toThrow(BadCallMessage);
    await expect(real().read(...await signed({ event: 'room_finished', ...base }, 'b'.repeat(32)))).rejects.toThrow(BadCallMessage);
  });
  it('closing a room that’s already gone is fine', async () => {
    await pretend((a) => [a.body.includes('gone') ? 404 : 200, a.body.includes('gone') ? { code: 'not_found', msg: 'no' } : {}], async (port, asked) => { await real(`ws://127.0.0.1:${port}`).close('r1'); await real(`ws://127.0.0.1:${port}`).close('gone'); expect(asked[0]!.path).toBe('POST /twirp/livekit.RoomService/DeleteRoom'); });
  });
  it('the stand-in never runs on the live site, nor answers at LiveKit’s address', async () => {
    const send = (provider: string) => POST(new Request('http://x', { method: 'POST', body: '{}' }), { params: Promise.resolve({ provider }) });
    expect((await send('livekit')).status).toBe(404); expect((await send('test')).status).toBe(400);
    vi.stubEnv('VERCEL_ENV', 'production'); expect(() => standInCalls()).toThrow(); expect(() => calls()).toThrow(/not set up/); expect((await send('test')).status).toBe(404); expect((await send('livekit')).status).toBe(500);
  });
});
