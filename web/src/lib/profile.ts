import 'server-only';
import type { CoachStatus } from './apply';
import { db, readAs, type Tx } from './db';
import { LONGEST_CAPTION } from './evidence';
import type { Currency } from './money';
import { readName, readUsername } from './people';
import { LANGUAGES, oneLine, PROFILE, priceProblem, readHours, readPrice, STEPS, type Step } from './profile-rules';
import { moderation } from './services/moderation';
import type { WeeklyHour } from './time';

export type Priced = { id: string; name: string; rank: string; price: number | null; credentials: string[] };
export type Piece = { id: string; path: string; caption: string };
export type Setup = {
  status: CoachStatus; username: string; name: string; bio: string; languages: string[]; avatar: string | null; banner: string | null; zone: string; currency: Currency; floor: number;
  weekly: WeeklyHour[]; games: Priced[]; showcase: Piece[]; done: boolean;
};
async function read(tx: Tx, who: string): Promise<Setup | null> {
  const [c] = await tx<Omit<Setup, 'weekly' | 'games' | 'showcase'>[]>`
    select c.status, a.username, coalesce(c.display_name, '') as name, coalesce(c.bio, '') as bio, c.languages, a.avatar_path as avatar, c.banner_path as banner, a.time_zone as zone, m.price_floor as floor, c.profile_done_at is not null as done,
           json_build_object('code', m.code, 'symbol', m.symbol, 'minorDigits', m.minor_digits, 'displayStep', m.display_step, 'perSgd', m.per_sgd) as currency
    from coaches c join accounts a on a.id = c.id join currencies m on m.code = a.currency where c.id = ${who}`;
  if (!c) return null;
  const weekly = await tx<WeeklyHour[]>`select weekday, hour from availability where coach_id = ${who} order by weekday, hour`;
  const games = await tx<Priced[]>`select g.id, e.name, g.rank, g.price, g.credentials from coach_games g join games e on e.id = g.game_id where g.coach_id = ${who} and g.status = 'approved' order by e.position`;
  const showcase = await tx<Piece[]>`select u.id, u.path, coalesce(s.caption, '') as caption from showcase s join uploads u on u.id = s.upload_id where s.coach_id = ${who} order by s.position`;
  return { ...c, weekly: [...weekly], games: [...games], showcase: [...showcase] };
}
export const getSetup = (who: string) => readAs(who, (tx) => read(tx, who));

/** The steps that still need something. Photos and the showcase never do. */
export const missing = (p: Setup): Step[] => STEPS.filter((s) => (s === 'about' ? !p.name || !p.bio || !p.languages.length : s === 'hours' ? !p.weekly.length : s === 'prices' ? !p.games.some((g) => g.price) : false));

type Fields = Record<string, string>;
/** What came of saving: problems by field, or none. 'gone' if their profile can't be set up any more. */
export type Saved = { fields: Fields } | 'gone' | null;
/** Changes the profile of a coach who is setting up or live, and no other. */
const change = (who: string, work: (tx: Tx) => Promise<unknown>) => db().begin(async (tx) => {
  const [c] = await tx`select id from coaches where id = ${who} and status in ('approved', 'live') for update`;
  if (!c) return 'gone';
  await work(tx); return null;
}) as Promise<'gone' | null>;

export async function saveAbout(who: string, typed: { name: string; bio: string; languages: string[] }): Promise<Saved> {
  const name = readName(typed.name), bio = typed.bio.normalize('NFC').replace(/\r\n/g, '\n').trim(), languages = LANGUAGES.filter((l) => typed.languages.includes(l)), fields: Fields = {}, claims = readUsername(name?.replace(/\s+/g, '.') ?? '');
  if (!name) fields.name = 'Enter the name gamers will see. Leave out symbols like @ and /.';
  else if (name.length > PROFILE.name) fields.name = `Keep it to ${PROFILE.name} characters.`;
  else if ('problem' in claims && claims.problem.includes('Harbourly team')) fields.name = 'That name is kept for the Harbourly team. Try another.';
  if (!bio) fields.bio = 'Tell gamers a little about you and how you coach.';
  else if (bio.length > PROFILE.bio) fields.bio = `Keep it to ${PROFILE.bio} characters.`;
  if (!languages.length) fields.languages = 'Choose at least one language you coach in.';
  if (Object.keys(fields).length) return { fields };
  return change(who, (tx) => tx`update coaches set display_name = ${name}, bio = ${bio}, languages = ${languages} where id = ${who}`);
}

export async function saveHours(who: string, typed: string[]): Promise<Saved> {
  const hours = readHours(typed);
  if (!hours.length) return { fields: { hours: 'Add at least one hour you can coach.' } };
  return change(who, async (tx) => { await tx`delete from availability where coach_id = ${who}`; await tx`insert into availability ${tx(hours.map((h) => ({ coach_id: who, ...h })))}`; });
}

/** Prices and credential lines by game. A game without a price isn't listed. */
export async function savePrices(who: string, typed: Record<string, { price: string; credentials: string[] }>): Promise<Saved> {
  const p = await getSetup(who), fields: Fields = {};
  if (!p) return 'gone';
  // A game that wasn't on their page yet, because the team has just approved it, stays as it is.
  const rows = p.games.filter((g) => typed[g.id]).map((g) => {
    const t = typed[g.id]!, price = t.price.trim(), credentials = t.credentials.map(oneLine).filter(Boolean).slice(0, PROFILE.credentials);
    const problem = price ? priceProblem(price, p.currency, p.floor) : null;
    if (problem) fields[`price-${g.id}`] = problem;
    if (credentials.some((c) => c.length > PROFILE.credential)) fields[`lines-${g.id}`] = `Keep each line to ${PROFILE.credential} characters.`;
    return { id: g.id, price: price && !problem ? readPrice(price, p.currency) : null, credentials };
  });
  if (!Object.keys(fields).length && !rows.some((r) => r.price) && !p.games.some((g) => g.price && !typed[g.id])) fields[`price-${rows[0]?.id ?? p.games[0]?.id}`] = 'Set a price for at least one game.';
  if (Object.keys(fields).length) return { fields };
  return change(who, async (tx) => { for (const r of rows) await tx`update coach_games set price = ${r.price}, credentials = ${r.credentials} where id = ${r.id} and coach_id = ${who} and status = 'approved'`; });
}

/** Captions by image. Each new one is checked automatically first, like the images. */
export async function saveCaptions(who: string, typed: Record<string, string>): Promise<Saved> {
  const p = await getSetup(who), fields: Fields = {};
  if (!p) return 'gone';
  const now = p.showcase.map((x) => ({ id: x.id, was: x.caption, caption: oneLine(typed[x.id] ?? x.caption) })).filter((x) => x.caption !== x.was);
  await Promise.all(now.map(async ({ id, caption }) => {
    if (caption.length > LONGEST_CAPTION) fields[`caption-${id}`] = `Keep it to ${LONGEST_CAPTION} characters.`;
    else if (caption) try { if (!await moderation().text(caption)) fields[`caption-${id}`] = 'This caption can’t be shown on Harbourly. Write a different one.'; } catch (e) { console.error('Caption check failed', e); fields[`caption-${id}`] = 'We couldn’t check this caption just now. Try again in a few minutes.'; }
  }));
  if (Object.keys(fields).length) return { fields };
  return change(who, async (tx) => { for (const { id, caption } of now) await tx`update showcase set caption = ${caption || null} where coach_id = ${who} and upload_id = ${id}`; });
}

/** The last step. Says which step still needs something, or that it's done, and then they may be live. */
export async function finishProfile(who: string): Promise<Step | 'gone' | null> {
  let left: Step | undefined;
  const r = await change(who, async (tx) => {
    left = missing((await read(tx, who))!)[0];
    if (!left) await tx`update coaches set profile_done_at = coalesce(profile_done_at, now()) where id = ${who}`;
  });
  return r ?? left ?? null;
}
