import 'server-only';
import sharp, { type ResizeOptions } from 'sharp';
import { db, readAs, type Tx } from './db';
import { FILE_TYPES, fileProblem, isPublic, LARGEST, LARGEST_FILE, MOST_FILES, SMALLEST, TYPES, type Kind, type Public } from './evidence';
import { soon } from './outbox';
import { files } from './services/files';
import { moderation } from './services/moderation';
import { DAY, HOUR } from './time';

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
/** An unused file goes after a day. A report takes one only while it's younger than this, so the two never meet. */
const UNUSED = DAY, USABLE = DAY - 4 * HOUR;
/** A picture can be small as a file and huge once opened. This is well over any phone's or screen's. */
const MOST_PIXELS = 60_000_000;
/** Kept at most this big: sharp enough to read a whole screen, and even a very long one. */
const KEPT_PIXELS = 16_000_000;
/** The browser's address for a file works for two hours, so something can still land there after we've looked. */
const DOOR_SHUT = 3 * HOUR;
const raw = (id: string) => `raw/${id}`;
/** Where a public picture is, in the public bucket. */
const shown = (kind: Public, id: string) => `${kind}/${id}.webp`;

/** What someone wants to add: evidence for a report, a screenshot that proves the rank of one of their games, or a picture for their profile. `replaces` is the showcase image it takes the place of. */
export type Want = { kind: Kind; name: string; type: string; bytes: number; game?: string; replaces?: string };

/** The game a proof is for, while its rank can still be changed: in an open application, or a live coach's own game with nothing at the team. Locks the coach, so nothing lands in one that has been sent. */
const proving = async (tx: Tx, who: string, game: string | null | undefined) => (game && UUID.test(game)
  ? await tx`select g.id from coach_games g join coaches c on c.id = g.coach_id where g.id = ${game} and c.id = ${who} and (c.status in ('draft', 'rejected') or c.status = 'live' and g.status <> 'under_review' and g.pending_rank is null) for update of c` : []).length > 0;
const FULL = `You can add up to ${MOST_FILES} images for each game.`;

/** Makes room for one file, and gives back where the browser puts it. */
export async function startUpload(who: string, { kind, name, type, bytes, game, replaces }: Want) {
  const problem = fileProblem(name, type, bytes, kind);
  if (problem) return { problem };
  if (kind === 'rank_proof' && !await db().begin((tx) => proving(tx, who, game))) return { problem: CLOSED };
  if ((kind === 'banner' || kind === 'showcase') && !(await db()`select from coaches where id = ${who} and status in ('approved', 'live')`).length) return { problem: NOT_NOW };
  const id = crypto.randomUUID(), url = await files().door(raw(id));
  await db()`insert into uploads (id, owner_id, kind, path, mime, bytes, file_name, check_status, coach_game_id, replaces) values (${id}, ${who}, ${kind}, ${raw(id)}, ${type}, ${bytes}, ${name}, 'private', ${kind === 'rank_proof' ? game! : null},
    ${kind === 'showcase' && replaces && UUID.test(replaces) ? db()`(select id from uploads where id = ${replaces} and owner_id = ${who} and kind = 'showcase')` : null})`;
  return { id, url };
}

/**
 * Checks a file once it has arrived, by looking at what it is rather than what it's called. Pictures are drawn again, which leaves behind
 * where and with what they were taken. Gives back what's wrong with it, or null once it can be used.
 */
export async function finishUpload(who: string, id: string): Promise<string | null> {
  if (!UUID.test(id)) return GONE;
  const [u] = await db()<{ kind: Kind; name: string; mime: string; ready: boolean }[]>`select kind, file_name as name, mime, ready_at is not null as ready from uploads where id = ${id} and owner_id = ${who} and check_status <> 'refused'`;
  if (!u) return GONE;
  if (u.ready) return null;
  const store = files(), size = await store.size(raw(id)), no = async (why: string) => { await store.remove([raw(id)]); return why; };   // its row goes with the unused ones
  if (size === null) return `${u.name} didn’t arrive. Add it again.`;
  if (size > LARGEST[u.kind]) return no(fileProblem(u.name, u.mime, size, u.kind)!);
  if (isPublic(u.kind)) return publish(who, id, { kind: u.kind, name: u.name }, store);
  const clean = await inTurn(async () => cleaned(await store.read(raw(id))));
  if (!clean || !TYPES[u.kind][clean.mime]) return no(`We couldn’t open ${u.name}. Save it again as a ${u.kind === 'evidence' ? 'JPG, PNG or PDF' : 'JPG or PNG'}, then add it.`);
  const path = `checked/${id}.${FILE_TYPES[clean.mime]}`;
  await store.write(path, clean.body, clean.mime);
  const problem = await db().begin(async (tx) => {
    const [row] = await tx<{ game: string | null }[]>`select coach_game_id as game from uploads where id = ${id}`;
    if (u.kind === 'rank_proof') {
      const open = await proving(tx, who, row?.game);
      // Asked twice at once: the other one has kept it, and the application may even have been sent since. Its file has to stay.
      if ((await tx`select from uploads where id = ${id} and ready_at is not null`).length) return null;
      if (!open) return CLOSED;
      const [has] = await tx<{ n: number }[]>`select count(*)::int as n from uploads where coach_game_id = ${row!.game} and kind = 'rank_proof' and ready_at is not null and answered_at is null and id <> ${id}`;
      if (has!.n >= MOST_FILES) return FULL;
    }
    await tx`update uploads set path = ${path}, mime = ${clean.mime}, bytes = ${clean.body.length}, ready_at = now() where id = ${id} and ready_at is null and check_status <> 'refused'`;
    return null;
  }) as string | null;
  await store.remove(problem ? [raw(id), path] : [raw(id)]);
  return problem;
}

/** The sizes they're kept at: a square for a photo, wide enough for a big screen for a banner, and a showcase image whole. */
const KEPT: Record<Public, ResizeOptions> = {
  avatar: { width: 512, height: 512, fit: 'cover' }, banner: { width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }, showcase: { width: 2000, height: 2000, fit: 'inside', withoutEnlargement: true },
};
/** A picture other people will see: drawn again at its size, checked automatically, and only then shown. What it replaces stays until that moment. */
async function publish(who: string, id: string, { kind, name }: { kind: Public; name: string }, store: ReturnType<typeof files>): Promise<string | null> {
  const thing = kind === 'avatar' ? 'photo' : 'image', [w, h] = SMALLEST[kind], done = async (why: string | null) => { await store.remove([raw(id)]); return why; };
  const made = await inTurn(async () => {
    try {
      const body = await store.read(raw(id)), { format, autoOrient: { width, height } } = await sharp(body, { limitInputPixels: MOST_PIXELS }).metadata();
      if (format !== 'jpeg' && format !== 'png' && format !== 'webp') return 'unreadable';
      if (width < w || height < h) return 'small';
      // See-through parts are filled in, so nothing can hide in them. What is checked is what is shown.
      const kept = await sharp(body, { limitInputPixels: MOST_PIXELS }).autoOrient().flatten({ background: '#030b17' }).resize(KEPT[kind]).webp({ quality: 86 }).toBuffer();
      return { kept, look: await sharp(kept).jpeg({ quality: 90 }).toBuffer() };
    } catch (e) { console.error('Picture not opened', e); return 'unreadable'; }
  });
  if (made === 'unreadable') return done(`We couldn’t open ${name}. Save it again as a JPG or PNG, then add it.`);
  if (made === 'small') return done(kind === 'avatar' ? `${name} is too small. Your photo needs to be at least ${w} by ${h} pixels.` : `${name} is too small. Your banner needs to be at least ${w} pixels wide.`);
  let fine: boolean;
  try { fine = await moderation().image(made.look); } catch (e) { console.error('Image check failed', e); return done(`We couldn’t check ${name} just now. Try again in a few minutes.`); }
  if (!fine) return done(`This ${thing} can’t be ${kind === 'avatar' ? 'used' : 'shown'} on Harbourly. Choose a different one.`);
  const path = shown(kind, id);
  await files('images').write(path, made.kept, 'image/webp');
  const r = await db().begin(async (tx) => {
    const old = await holding(tx, who, kind);
    if (!old) return { why: NOT_NOW };
    const [row] = await tx`update uploads set path = ${path}, mime = 'image/webp', bytes = ${made.kept.length}, check_status = 'passed', ready_at = now() where id = ${id} and ready_at is null and check_status <> 'refused' returning replaces`;
    if (!row) return {};
    if (kind === 'avatar') await tx`update accounts set avatar_path = ${path} where id = ${who}`;
    else if (kind === 'banner') await tx`update coaches set banner_path = ${path} where id = ${who}`;
    else {
      // In place of another: that one stays up until now, and its caption stays with its place.
      const [was] = row.replaces ? await tx<{ path: string }[]>`update showcase s set upload_id = ${id} from uploads u where u.id = s.upload_id and s.coach_id = ${who} and s.upload_id = ${row.replaces} returning u.path` : [];
      if (was) return { gone: await letGo(tx, who, was.path) };
      const [has] = await tx<{ n: number }[]>`select count(*)::int as n from showcase where coach_id = ${who}`;
      if (has!.n >= MOST_FILES) { await detach(tx, who, tx`id = ${id}`); return { why: `Your showcase can have up to ${MOST_FILES} images.`, gone: path }; }
      await tx`insert into showcase (coach_id, position, upload_id) values (${who}, ${has!.n + 1}, ${id})`;
    }
    return { gone: await letGo(tx, who, kind === 'showcase' ? null : old.path) };
  }) as { why?: string; gone?: string | null };
  tidyUp(r.gone);
  return done(r.why ?? null);
}
const NOT_NOW = 'You can’t change your profile right now. Open your Coach dashboard to see how it stands.';
/** Locks what a picture belongs to, and gives back the one there now. Null if it can't be changed. Anyone may have a photo; the rest is for coaches who are in. */
async function holding(tx: Tx, who: string, kind: Public) {
  const [row] = kind === 'avatar' ? await tx<{ path: string | null }[]>`select avatar_path as path from accounts where id = ${who} for update`
    : await tx<{ path: string | null }[]>`select banner_path as path from coaches where id = ${who} and status in ('approved', 'live') for update`;
  return row ?? null;
}
const letGo = async (tx: Tx, who: string, path: string | null) => { if (path) await detach(tx, who, tx`path = ${path}`); return path; };
/** Takes a picture off the public web now. If that fails, the timed job does it with the unused ones. */
const tidyUp = (path: string | null | undefined) => { if (path && !path.startsWith('/')) soon(() => files('images').remove([path])); };

/** Takes down a photo or banner, or one showcase image by its upload. */
export async function removePicture(who: string, kind: Public, id?: string) {
  const gone = await db().begin(async (tx) => {
    const now = await holding(tx, who, kind);
    if (!now) return null;
    if (kind === 'avatar') await tx`update accounts set avatar_path = null where id = ${who}`;
    else if (kind === 'banner') await tx`update coaches set banner_path = null where id = ${who}`;
    else {
      const [s] = await tx<{ position: number; path: string }[]>`delete from showcase s using uploads u where u.id = s.upload_id and s.coach_id = ${who} and s.upload_id = ${id && UUID.test(id) ? id : null} returning s.position, u.path`;
      if (!s) return null;
      await tx`update showcase set position = position - 1 where coach_id = ${who} and position > ${s.position}`;
      return letGo(tx, who, s.path);
    }
    return letGo(tx, who, now.path);
  }) as string | null;
  tidyUp(gone);
}

const CLOSED = 'This can’t be changed right now. Reload the page to see how it stands.';

/** Moves a showcase image one place towards the start or the end, changing places with the one there. */
export const movePiece = (who: string, id: string, by: 1 | -1) => db().begin(async (tx) => {
  if (!UUID.test(id) || !await holding(tx, who, 'showcase')) return;
  const [a] = await tx<{ at: number }[]>`select position as at from showcase where coach_id = ${who} and upload_id = ${id}`, to = (a?.at ?? 0) + by;
  if (a && (await tx`select from showcase where coach_id = ${who} and position = ${to}`).length) await tx`update showcase set position = case position when ${to} then ${a.at}::int else ${to}::int end where coach_id = ${who} and position in (${a.at}, ${to})`;
});

/** Lets go of files at once: nothing shows them any more. The timed job deletes them once nothing new can land at their address. */
export const detach = (tx: Tx, who: string, which: ReturnType<Tx>) => tx`update uploads set check_status = 'refused', ready_at = null, coach_game_id = null where owner_id = ${who} and ${which}`;
const GONE = 'That file isn’t here any more. Add it again.';

/** One picture at a time on each server. An open one takes hundreds of megabytes, and running out would take everyone else's page down too. */
let turn: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>) => { const mine = turn.then(work); turn = mine.catch(() => {}); return mine; };

export async function cleaned(body: Buffer): Promise<{ body: Buffer; mime: string } | null> {
  if (body.subarray(0, 5).toString('latin1') === '%PDF-') return { body, mime: 'application/pdf' };
  try {
    const { format, autoOrient: { width, height } } = await sharp(body, { limitInputPixels: MOST_PIXELS }).metadata();
    if (format !== 'jpeg' && format !== 'png' && format !== 'webp') return null;
    // Turned the right way up first, because that is written in what's left behind.
    const less = Math.sqrt(KEPT_PIXELS / (width * height));
    const picture = () => { const p = sharp(body, { limitInputPixels: MOST_PIXELS }).autoOrient(); return less < 1 ? p.resize({ width: Math.max(1, Math.floor(width * less)) }) : p; };
    const out = await picture().toFormat(format, format === 'png' ? {} : { quality: 90 }).toBuffer();
    return out.length <= LARGEST_FILE ? { body: out, mime: `image/${format}` } : { body: await picture().webp({ quality: 80 }).toBuffer(), mime: 'image/webp' };
  } catch { return null; }
}

/** A web address to open a file at, for someone who may see it. */
export async function openFile(who: string, id: string): Promise<string | null> {
  if (!UUID.test(id)) return null;
  const [f] = await readAs(who, (tx) => tx<{ path: string; mime: string; name: string }[]>`select path, mime, file_name as name from uploads where id = ${id} and kind in ('evidence', 'rank_proof') and ready_at is not null`);
  // A PDF can carry things that run, so it's saved rather than opened.
  return f ? files().link(f.path, f.mime === 'application/pdf' ? f.name : undefined) : null;
}

/** Ties someone's files to a report. False if any isn't theirs, isn't ready, or is used already. */
export async function attach(tx: Tx, who: string, report: string, side: 'gamer' | 'coach', ids: string[]) {
  const own = [...new Set(ids)];
  if (own.length > MOST_FILES || !own.every((id) => UUID.test(id))) return false;
  if (!own.length) return true;
  const ok = await tx`select id from uploads u where id = any(${own}) and owner_id = ${who} and kind = 'evidence' and ready_at is not null and created_at > now() - ${USABLE} * interval '1 millisecond'
    and not exists (select from dispute_files f where f.upload_id = u.id) for update`;
  if (ok.length !== own.length) return false;
  await tx`insert into dispute_files (dispute_id, upload_id, side) select ${report}, x, ${side} from unnest(${own}::uuid[]) x`;
  return true;
}

/** For the timed job: files that were never finished, never used or let go of, and whatever was put at a used one's address after we'd looked. */
export async function dropUnused() {
  const sql = db(), old = await sql<{ id: string; path: string; kind: Kind }[]>`
    select id, path, kind from uploads u where created_at < now() - ${UNUSED} * interval '1 millisecond' and check_status <> 'passed' and (ready_at is null or kind = 'evidence')
      and not exists (select from dispute_files f where f.upload_id = u.id) limit 50`;
  if (old.length) {
    await files().remove(old.flatMap((u) => [u.path, raw(u.id)]));
    const seen = old.flatMap((u) => (isPublic(u.kind) ? [shown(u.kind, u.id)] : []));
    if (seen.length) await files('images').remove(seen);
    await sql`delete from uploads where id = any(${old.map((u) => u.id)})`;
  }
  const late = await sql<{ id: string }[]>`select id from uploads where ready_at is not null and swept_at is null and created_at < now() - ${DOOR_SHUT} * interval '1 millisecond' limit 50`;
  if (late.length) { await files().remove(late.map((u) => raw(u.id))); await sql`update uploads set swept_at = now() where id = any(${late.map((u) => u.id)})`; }
}
