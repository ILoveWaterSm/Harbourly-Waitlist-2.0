import sharp, { type Sharp } from 'sharp';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { goodbye, newcomer } from '../test/coach';
import { hasChanged, asSent, problemsIn, readLink, REJECTIONS, type Rejection } from './application';
import { addGame, canCoachFrom, getApplication, removeGame, removeProof, saveDraft, startApplication, submitApplication } from './apply';
import { db, readAs } from './db';
import { compose } from './emails';
import { fileProblem } from './evidence';
import { standInFiles } from './services/files.standin';
import { DAY, LIMITS } from './time';
import { dropUnused, finishUpload, openFile, startUpload } from './uploads';

beforeAll(() => { process.env.TEST_LOGIN = '1'; });
afterAll(async () => { await goodbye(); await db().end(); });
const sql = () => db();
const team = async (fn: string, ...args: unknown[]) => Object.values((await sql().unsafe(`select team.${fn}(${args.map((_, i) => `$${i + 1}`).join()})`, args as never[]))[0]!)[0] as string;
const picture = () => sharp({ create: { width: 60, height: 40, channels: 3, background: '#2d6' } }).png().toBuffer();
async function prove(who: string, game: string) {
  const body = await picture(), made = await startUpload(who, { kind: 'rank_proof', name: 'rank.png', type: 'image/png', bytes: body.length, game }) as { id: string; problem?: string };
  if (made.problem) return made.problem;
  await standInFiles().write(`raw/${made.id}`, body, 'image/png'); return await finishUpload(who, made.id) ?? made;
}
const typed = (ranks = {}) => ({ ranks, link: '', story: 'I like teaching.' });
/** Someone with an application ready to send. */
async function filled() {
  const { id: who, username } = await newcomer(); await startApplication(who); await addGame(who, 'valorant');
  const game = (await getApplication(who))!.games[0]!.id; await saveDraft(who, typed({ [game]: 'Immortal 2' })); await prove(who, game);
  return { who, username, game };
}
const sent = async () => { const a = await filled(); expect(await submitApplication(a.who)).toBe('done'); return a; };
const status = async (who: string) => (await getApplication(who))!.status;
const mails = async (who: string) => (await sql()`select kind from emails where account_id = ${who} order by id`).map((m) => m.kind);

describe('the words and rules of the form', () => {
  const game = (more = {}) => ({ id: 'g', gameId: 'valorant', name: 'Valorant', rank: 'Immortal 2', proofs: [{ id: 'a', name: 'a' }, { id: 'b', name: 'b' }], ...more }), a = { games: [game()], link: '', story: 'Because.' };
  it('says what is missing', () => {
    expect(problemsIn(a)).toEqual({}); expect(Object.keys(problemsIn({ games: [], link: 'not a link', story: ' ' }))).toEqual(['games', 'link', 'story']);
    expect(Object.keys(problemsIn({ ...a, games: [game({ rank: ' ', proofs: [] })] }))).toEqual(['rank-g', 'proof-g']);
  });
  it('reads web addresses, and nothing else', () => {
    expect(readLink('metafy.gg/@kairo')).toBe('https://metafy.gg/@kairo'); expect(readLink(' https://www.fiverr.com/x ')).toBe('https://www.fiverr.com/x');
    for (const bad of ['javascript:alert(1)', 'kairo', 'http://localhost', 'https://a:b@evil.com', 'two words.com', 'data:text/html,x', '']) expect(readLink(bad)).toBeNull();
  });
  it('notices a change in the part the team pointed at, whatever the order', () => {
    const was = asSent(a); expect(hasChanged({ ...a, games: [game({ proofs: [{ id: 'b', name: '' }, { id: 'a', name: '' }], rank: 'Immortal 2 ' })] }, was, 'games')).toBe(false);
    expect(hasChanged({ ...a, games: [game({ rank: 'Immortal 1' })] }, was, 'games')).toBe(true); expect(hasChanged({ ...a, story: 'More.' }, was, 'games')).toBe(false); expect(hasChanged({ ...a, story: 'More.' }, was, 'any')).toBe(true); expect(hasChanged(a, null, null)).toBe(true);
  });
  it('names the size and type an image can have', () => {
    expect(fileProblem('rank-proof.heic', 'image/heic', 9, 'rank_proof')).toBe('rank-proof.heic isn’t a JPG, PNG or WebP. Save it as one of those and try again.');
    expect(fileProblem('season-stats.png', 'image/png', 14.2 * 1024 * 1024, 'rank_proof')).toBe('season-stats.png is 14.2 MB. Images can be up to 10 MB.'); expect(fileProblem('a.pdf', 'application/pdf', 9, 'rank_proof')).not.toBeNull();
  });
});

describe('applying', () => {
  it('starts once, and only where coaches can be paid', async () => {
    const { id } = await newcomer(), far = await newcomer('ID'); expect(await getApplication(id)).toBeNull(); expect(await Promise.all([startApplication(id), startApplication(id)])).toEqual([true, true]); expect(await status(id)).toBe('draft');
    expect(await startApplication(far.id)).toBe(false); expect(await canCoachFrom(far.id)).toEqual({ country: 'Indonesia', open: false }); expect(await getApplication(far.id)).toBeNull();
  });
  it('keeps a half-finished draft, and refuses to send it', async () => {
    const { id } = await newcomer(); await startApplication(id); expect(await submitApplication(id)).toBe('unfinished');
    await addGame(id, 'valorant'); await addGame(id, 'valorant'); await addGame(id, 'chess'); const g = (await getApplication(id))!.games; expect(g).toHaveLength(1);
    await saveDraft(id, { ranks: { [g[0]!.id]: 'x'.repeat(60) }, link: 'half a li', story: '' }); expect(await getApplication(id)).toMatchObject({ link: 'half a li', story: '', games: [{ rank: 'x'.repeat(40) }] }); expect(await submitApplication(id)).toBe('unfinished');
  });
  it('is sent once, and can’t be changed while it’s being checked', async () => {
    const { who, game } = await filled(); expect((await Promise.all([submitApplication(who), submitApplication(who)])).sort()).toEqual(['done', 'gone']); expect(await mails(who)).toEqual(['application_sent']);
    expect(await saveDraft(who, typed({ [game]: 'Radiant' }))).toBe(false); await removeGame(who, game); await addGame(who, 'riftbound'); expect(await prove(who, game)).toMatch(/can’t be changed/); expect((await getApplication(who))!.games).toMatchObject([{ rank: 'Immortal 2', proofs: [{ name: 'rank.png' }] }]);
  });
  it('can’t be touched by someone else', async () => {
    const mine = await filled(), other = await filled(), proof = (await getApplication(mine.who))!.games[0]!.proofs[0]!.id;
    await saveDraft(other.who, typed({ [mine.game]: 'Hacked' })); await removeGame(other.who, mine.game); await removeProof(other.who, proof); expect(await prove(other.who, mine.game)).toMatch(/can’t be changed/); expect((await getApplication(mine.who))!.games).toMatchObject([{ rank: 'Immortal 2', proofs: [{ id: proof }] }]);
    expect(await openFile(other.who, proof)).toBeNull(); expect(await openFile(mine.who, proof)).toContain('/test-files/'); expect(await readAs(other.who, (tx) => tx`select id from uploads where id = ${proof}`)).toHaveLength(0);
  });
  it('takes up to five screenshots for a game, even all at once, and drops what was removed', async () => {
    const { who, game } = await filled(), more = await Promise.all([1, 2, 3, 4, 5, 6].map(() => prove(who, game))); expect(more.filter((x) => typeof x === 'string')).toHaveLength(2); const all = (await getApplication(who))!.games[0]!.proofs; expect(all).toHaveLength(5);
    const [{ path }] = await sql()`select path from uploads where id = ${all[0]!.id}` as unknown as [{ path: string }]; await removeProof(who, all[0]!.id); expect((await getApplication(who))!.games[0]!.proofs).toHaveLength(4); expect(await openFile(who, all[0]!.id)).toBeNull(); expect(await finishUpload(who, all[0]!.id)).not.toBeNull();
    await removeGame(who, game); await sql()`update uploads set created_at = now() - interval '2 days' where owner_id = ${who}`; await dropUnused(); expect(await sql()`select id from uploads where owner_id = ${who}`).toHaveLength(0); expect(await standInFiles().size(path)).toBeNull();
  });
  it('keeps the proof of an application, however old', async () => {
    const { who } = await sent(); await sql()`update uploads set created_at = now() - interval '9 days' where owner_id = ${who}`; await dropUnused(); expect((await getApplication(who))!.games[0]!.proofs).toHaveLength(1);
  });
});

describe('the team’s answer', () => {
  it('approves, with the username typed any way', async () => {
    const { who, username, game } = await sent(); expect(await sql()`select games, attempt, look_closer from team.applications where coach = ${username}`).toEqual([{ games: 'Valorant: Immortal 2', attempt: 1, look_closer: false }]); expect(await sql()`select rank, path from team.rank_proof where coach = ${username}`).toMatchObject([{ rank: 'Immortal 2', path: expect.stringMatching(/^checked\//) }]);
    expect(await team('approve_coach', `@${username.toUpperCase()} `)).toContain('approved'); expect(await status(who)).toBe('approved'); expect((await sql()`select status from coach_games where id = ${game}`)[0]!.status).toBe('approved'); expect(await mails(who)).toEqual(['application_sent', 'application_approved']); await expect(team('approve_coach', username)).rejects.toThrow(/is approved/);
  });
  it('sends back, keeps everything, and asks for a change in that part', async () => {
    const { who, username, game } = await sent(); await expect(team('reject_coach', username, 'ugly')).rejects.toThrow(/Unknown reason/); await expect(team('reject_coach', username, 'other')).rejects.toThrow(/needs a note/); await expect(team('reject_coach', 'nobody', 'link')).rejects.toThrow(/no coach application/);
    await team('reject_coach', username, 'rank_not_shown', ' Valorant shows Diamond. '); expect(await getApplication(who)).toMatchObject({ status: 'rejected', reason: 'rank_not_shown', note: 'Valorant shows Diamond.', flagged: 'games', wait: null, games: [{ rank: 'Immortal 2', proofs: [{ name: 'rank.png' }] }] });
    expect(await submitApplication(who)).toBe('unfinished'); await saveDraft(who, { ranks: {}, link: '', story: 'Other words.' }); expect(await submitApplication(who)).toBe('unfinished'); await saveDraft(who, typed({ [game]: 'Diamond 3' })); expect(await submitApplication(who)).toBe('done'); expect((await getApplication(who))!.reason).toBe('rank_not_shown');
  });
  it('sees through a link that only gained its https://', async () => {
    const { who, username, game } = await filled(); await saveDraft(who, { ranks: { [game]: 'Immortal 2' }, link: 'metafy.gg/kairo', story: 'I like teaching.' }); await submitApplication(who); expect((await getApplication(who))!.link).toBe('https://metafy.gg/kairo'); await team('reject_coach', username, 'link'); expect(await submitApplication(who)).toBe('unfinished');
  });
  it('keeps a proof whose upload is finished twice, once after sending', async () => {
    const { who, username } = await sent(), [u] = await sql()`select id, path from uploads where owner_id = ${who}`; await sql()`update uploads set ready_at = null where id = ${u!.id}`; await standInFiles().write(`raw/${u!.id}`, await picture(), 'image/png');
    // The row reads as not ready to the second one, and is ready by the time it has the lock.
    const real = sharp.prototype.toBuffer, slow = vi.spyOn(sharp.prototype, 'toBuffer').mockImplementation(async function (this: Sharp) { await sql()`update uploads set ready_at = now() where id = ${u!.id}`; return real.call(this) as never; }); try { expect(await finishUpload(who, u!.id)).toBeNull(); } finally { slow.mockRestore(); }
    expect(await standInFiles().size(u!.path)).not.toBeNull(); expect(await sql()`select 1 from team.rank_proof where coach = ${username}`).toHaveLength(1);
  });
  it('ties only proof to a game', async () => {
    const mine = await filled(), other = await newcomer(); for (const game of [mine.game, 'nonsense']) { const r = await startUpload(other.id, { kind: 'evidence', name: 'a.png', type: 'image/png', bytes: 9, game }) as { id: string }; expect((await sql()`select coach_game_id from uploads where id = ${r.id}`)[0]!.coach_game_id).toBeNull(); }
  });
  it('makes them wait 14 days from the third time on', async () => {
    const { who, username, game } = await sent(); let n = 0; const again = async () => { await saveDraft(who, typed({ [game]: `Rank ${++n}` })); return submitApplication(who); };
    for (let i = 0; i < 2; i++) { await team('reject_coach', username, 'rank_too_low'); expect(await again()).toBe('done'); }
    expect(await team('reject_coach', username, 'rank_too_low')).toMatch(/again from \d\d/); const { wait } = (await getApplication(who))!; expect(Math.abs(+wait! - Date.now() - LIMITS.reapply)).toBeLessThan(DAY / 100); expect(await again()).toBe('unfinished');
    await sql()`update coaches set reapply_after = now() where id = ${who}`; expect(await again()).toBe('done'); expect((await mails(who)).filter((k) => k === 'application_rejected')).toHaveLength(3); await team('approve_coach', username); expect((await getApplication(who))).toMatchObject({ status: 'approved', reason: null, wait: null });
  });
  it('closes for good', async () => {
    const { who, username } = await sent(); await team('not_eligible', username); expect(await status(who)).toBe('not_eligible'); expect(await submitApplication(who)).toBe('gone'); expect(await startApplication(who)).toBe(true); expect(await status(who)).toBe('not_eligible'); await expect(sql()`update coaches set status = 'submitted' where id = ${who}`).rejects.toThrow(/cannot move/);
  });
  it('has words for every reason, in the emails too', async () => {
    const letter = (kind: string, data = {}) => compose({ kind, data, zone: 'Asia/Singapore', now: new Date() });
    for (const reason of Object.keys(REJECTIONS) as Rejection[]) { const { username, who } = await sent(); await team('reject_coach', username, reason, 'A note.'); const [m] = await sql()`select data from emails where account_id = ${who} and kind = 'application_rejected'`; expect(letter('application_rejected', m!.data)!.lines).toEqual([REJECTIONS[reason], 'From the team: “A note.”', expect.stringContaining('send it again now')]); }
    expect(letter('application_rejected', { reason: 'link', until: '2026-10-19T04:00:00Z' })!.lines[1]).toContain('from Mon 19 Oct'); for (const k of ['application_sent', 'application_approved', 'application_closed']) expect(letter(k, { path: '/x' })!.subject).toBeTruthy();
  });
});
