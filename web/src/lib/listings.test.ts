import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { booked, idOf } from '../test/booked';
import { goodbye, live } from '../test/coach';
import { getCoachDay } from './coach-dashboard';
import { getCoaches } from './coaches';
import { db } from './db';
import { compose } from './emails';
import { dropListing, dropListingProof, getListing, getListings, sendListing, startListing } from './listings';
import { payout } from './money';
import { getSetup, saveAbout, saveCaptions, saveHours, savePrices } from './profile';
import { standInFiles } from './services/files.standin';
import { finishUpload, movePiece, removePicture, startUpload, type Want } from './uploads';

beforeAll(() => { process.env.TEST_LOGIN = '1'; });
afterAll(async () => { await goodbye(); await db().end(); });
const sql = () => db();
async function add(who: string, more: Partial<Want>, color = '#2d6') {
  const body = await sharp({ create: { width: 600, height: 400, channels: 3, background: color } }).png().toBuffer(), made = await startUpload(who, { kind: 'rank_proof', name: 'a.png', type: 'image/png', bytes: body.length, ...more }) as { id: string; problem?: string };
  if (made.problem) return { problem: made.problem };
  await standInFiles().write(`raw/${made.id}`, body, 'image/png'); const problem = await finishUpload(who, made.id); return problem ? { problem } : { id: made.id };
}
const mails = async (who: string) => (await sql()`select kind, data from emails where account_id = ${who} order by id`), shown = async (name: string) => (await getCoaches(null, name))[0]?.games.map((g) => `${g.gameId} ${g.rank}`).sort();
const letter = (m: { kind: string; data: Record<string, string> }) => compose({ kind: m.kind, data: m.data, zone: 'Asia/Singapore', now: new Date() })!;

describe('a new rank', () => {
  it('needs new proof, keeps the old rank up, and takes its place once approved', async () => {
    const c = await live(), send = (rank: string) => sendListing(c.id, c.game, { rank, price: '' });
    expect(await send('Radiant')).toMatchObject({ fields: { proof: expect.any(String) } }); expect(await send('Immortal 2')).toMatchObject({ fields: { rank: expect.stringMatching(/see now/) } }); expect(await send(' ')).toMatchObject({ fields: { rank: expect.any(String) } });
    expect(await add(c.id, { game: c.game })).toHaveProperty('id'); expect(await send('Radiant')).toBeNull(); expect(await shown(c.username)).toEqual(['valorant Immortal 2']); expect(await getListing(c.id, c.game)).toMatchObject({ pending: 'Radiant', rank: 'Immortal 2', status: 'approved' });
    expect(await send('Radiant 1')).toBe('gone'); expect(await add(c.id, { game: c.game })).toMatchObject({ problem: expect.stringMatching(/can’t be changed/) });
    expect(await sql()`select what, rank, shown_now from team.listings where coach = ${c.username}`).toMatchObject([{ what: 'new rank', rank: 'Radiant', shown_now: 'Immortal 2' }]); expect(await sql()`select earlier from team.rank_proof where coach = ${c.username}`).toMatchObject([{ earlier: false }]);
    await sql()`select team.approve_game(${c.username}, 'Valorant')`; expect(await shown(c.username)).toEqual(['valorant Radiant']); expect(await getListing(c.id, c.game)).toMatchObject({ pending: null, proofs: [] }); expect(letter((await mails(c.id)).at(-1) as never).subject).toBe('Your new Valorant rank is on your profile');
    await expect(sql()`select team.approve_game(${c.username}, 'valorant')`).rejects.toThrow(/Nothing from/);
  });
  it('can be turned down with a reason, and sent again with other proof', async () => {
    const c = await live(); await add(c.id, { game: c.game }); await sendListing(c.id, c.game, { rank: 'Radiant', price: '' }); await expect(sql()`select team.decline_game(${c.username}, 'valorant', 'other')`).rejects.toThrow(/needs a note/); await expect(sql()`select team.decline_game(${c.username}, 'valorant', 'link')`).rejects.toThrow(/Unknown/);
    await sql()`select team.decline_game(${c.username}, 'valorant', 'proof_unclear', 'Too dark.')`; expect(await shown(c.username)).toEqual(['valorant Immortal 2']); expect(await getListing(c.id, c.game)).toMatchObject({ reason: 'proof_unclear', note: 'Too dark.', pending: null, proofs: [] });
    const m = letter((await mails(c.id)).at(-1) as never); expect(m.lines.join(' ')).toMatch(/too hard to read.*Too dark.*still see the rank you had/); expect(m.path).toBe(`/coach/profile/games/${c.game}`);
    await add(c.id, { game: c.game }); expect(await sendListing(c.id, c.game, { rank: 'Radiant', price: '' })).toBeNull(); await sql()`select team.approve_game(${c.username}, 'valorant')`; expect(await shown(c.username)).toEqual(['valorant Radiant']);
  });
});

describe('a new game', () => {
  it('is hidden until approved, then bookable at its price', async () => {
    const c = await live(), id = (await startListing(c.id, 'riftbound'))!; expect(await startListing(c.id, 'riftbound')).toBe(id); expect(await startListing(c.id, 'chess')).toBeNull();
    expect(await sendListing(c.id, id, { rank: 'Top 8', price: '9' })).toMatchObject({ fields: { price: expect.stringMatching(/lowest price/), proof: expect.any(String) } }); const p = await add(c.id, { game: id }) as { id: string }; expect(await dropListingProof(c.id, p.id)).toBe(true); expect((await getListing(c.id, id))!.proofs).toEqual([]);
    await add(c.id, { game: id }); expect(await sendListing(c.id, id, { rank: 'Top 8', price: '50' })).toBeNull(); expect(await shown(c.username)).toEqual(['valorant Immortal 2']); await dropListing(c.id, id); expect(await getListing(c.id, id)).toMatchObject({ status: 'under_review' });
    // The team says yes while an older page of prices is still open: saving that page leaves the new game alone.
    await sql()`select team.approve_game(${c.username}, 'riftbound')`; expect(await savePrices(c.id, { [c.game]: { price: '60', credentials: [] } })).toBeNull(); expect((await getListings(c.id)).map((l) => l.price)).toEqual(expect.arrayContaining([5000, 6000])); expect(await shown(c.username)).toEqual(['riftbound Top 8', 'valorant Immortal 2']);
  });
  it('turned down, it can be sent again or thrown away', async () => {
    const c = await live(), id = (await startListing(c.id, 'riftbound'))!; await add(c.id, { game: id }); await sendListing(c.id, id, { rank: 'Top 8', price: '50' }); await sql()`select team.decline_game(${c.username}, 'riftbound', 'rank_too_low')`; expect(await getListing(c.id, id)).toMatchObject({ status: 'declined', reason: 'rank_too_low' }); expect(letter((await mails(c.id)).at(-1) as never).subject).toBe('Riftbound wasn’t added to your profile'); await dropListing(c.id, id); expect(await getListing(c.id, id)).toBeNull();
  });
  it('is only for live coaches, and only their own', async () => {
    const a = await live(), b = await live(); expect(await getListing(b.id, a.game)).toBeNull(); expect(await sendListing(b.id, a.game, { rank: 'Radiant', price: '' })).toBe('gone'); expect(await add(b.id, { game: a.game })).toHaveProperty('problem'); const p = await add(a.id, { game: a.game }) as { id: string }; expect(await dropListingProof(b.id, p.id)).toBeNull();
    await sql()`update coaches set status = 'suspended' where id = ${a.id}`; expect(await startListing(a.id, 'riftbound')).toBeNull(); expect(await sendListing(a.id, a.game, { rank: 'Radiant', price: '' })).toBe('gone'); expect(await saveHours(a.id, ['1-1-2'])).toBe('gone');
  });
});

describe('a live profile', () => {
  it('saves at once, and always keeps an hour and a price', async () => {
    const c = await live(); expect(await saveAbout(c.id, { name: 'Sam', bio: 'New words.', languages: ['Malay'] })).toBeNull(); expect((await getCoaches(null, c.username))[0]).toMatchObject({ name: 'Sam', bio: 'New words.', languages: ['Malay'] });
    expect(await saveHours(c.id, [])).toMatchObject({ fields: { hours: expect.any(String) } }); expect(await savePrices(c.id, { [c.game]: { price: '', credentials: [] } })).toMatchObject({ fields: expect.any(Object) }); expect(await savePrices(c.id, {})).toBeNull(); expect(await shown(c.username)).toHaveLength(1);
  });
  it('replaces a showcase image in place once the new one passes, and changes the order', async () => {
    const c = await live(), piece = (more: Partial<Want> = {}, color?: string) => add(c.id, { kind: 'showcase', ...more }, color), order = async () => (await getSetup(c.id))!.showcase.map((s) => s.id);
    const [a, b, d] = [await piece(), await piece(), await piece()] as { id: string }[]; await saveCaptions(c.id, { [b!.id]: 'Middle' }); expect(await piece({ replaces: b!.id }, '#f00')).toMatchObject({ problem: expect.stringMatching(/can’t be shown/) }); expect(await order()).toEqual([a!.id, b!.id, d!.id]);
    const e = await piece({ replaces: b!.id }) as { id: string }; expect(await order()).toEqual([a!.id, e.id, d!.id]); expect((await getSetup(c.id))!.showcase[1]!.caption).toBe('Middle'); expect((await sql()`select check_status from uploads where id = ${b!.id}`)[0]).toEqual({ check_status: 'refused' });
    await movePiece(c.id, d!.id, -1); await movePiece(c.id, a!.id, -1); await movePiece(c.id, e.id, 1); expect(await order()).toEqual([a!.id, d!.id, e.id]);
    // Replacing one of five works; one that was taken down meanwhile just adds; someone else's changes nothing of theirs.
    await piece(); await piece(); expect(await piece()).toMatchObject({ problem: expect.stringMatching(/up to 5/) }); expect(await piece({ replaces: a!.id })).toHaveProperty('id'); expect(await order()).toHaveLength(5);
    const o = await live(); await add(o.id, { kind: 'showcase', replaces: d!.id }); expect(await order()).toContain(d!.id); await removePicture(c.id, 'showcase', d!.id); await piece({ replaces: d!.id }); expect(await order()).toHaveLength(5);
  });
});

describe('the coach dashboard', () => {
  it('adds up what is released and held, and knows nothing of the gamer’s money', async () => {
    const c = await live(), day = () => getCoachDay(c.id, c.username), snap = await idOf('snapking'), own = { coach: c.username, price: 4500, fee: 270 }; expect(await day()).toMatchObject({ brandNew: true, released: 0, held: 0, todo: [], listings: [{ name: 'Valorant' }] });
    await booked({ ...own, status: 'completed', more: { coach_payout: 3960 } }); await booked(own); await booked({ ...own, status: 'refunded', more: { coach_payout: 0, gamer_refund: 4770 } }); const r = await booked({ ...own, status: 'disputed' });
    await sql()`insert into disputes (booking_id, filed_by, about, reason, description, respond_by) values (${r}, 'gamer', 'session', 'ended_early', 'x', now() + interval '1 day')`;
    const now = await day(); expect(now).toMatchObject({ brandNew: false, released: 3960, held: 2 * payout(4500, 0.12).payout, heldFor: 2, troubles: [], todo: [{ kind: 'respond', b: { id: r, name: 'snapking' } }] }); expect(JSON.stringify(now)).not.toMatch(/4770|270|platform|refund/); expect(JSON.stringify(now)).not.toContain(snap);
    await sql()`update disputes set responded_at = now(), response = 'y', status = 'under_review' where booking_id = ${r}`; expect(await day()).toMatchObject({ todo: [], troubles: [{ by: 'gamer', status: 'under_review' }] });
  });
  it('doesn’t show a gamer’s payment problem', async () => { const c = await live(), b = await booked({ coach: c.username, status: 'completed', more: { coach_payout: 3960 } }); await sql()`insert into disputes (booking_id, filed_by, about, reason, description) values (${b}, 'gamer', 'payment', 'wrong_amount', 'x')`; expect((await getCoachDay(c.id, c.username)).troubles).toEqual([]); });
});
