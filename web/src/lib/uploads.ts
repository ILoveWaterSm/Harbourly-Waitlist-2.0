import 'server-only';
import sharp from 'sharp';
import { db, readAs, type Tx } from './db';
import { FILE_TYPES, fileProblem, LARGEST, LARGEST_FILE, MOST_FILES, TYPES, type Kind } from './evidence';
import { files } from './services/files';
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

/** What someone wants to add: evidence for a report, or a screenshot that proves the rank of one of their games. */
export type Want = { kind: Kind; name: string; type: string; bytes: number; game?: string };

/** The game a proof is for, while its application can still be changed. Locks the application, so nothing lands in one that has been sent. */
const proving = async (tx: Tx, who: string, game: string | null | undefined) => (game && UUID.test(game)
  ? await tx`select g.id from coach_games g join coaches c on c.id = g.coach_id where g.id = ${game} and c.id = ${who} and c.status in ('draft', 'rejected') for update of c` : []).length > 0;
const FULL = `You can add up to ${MOST_FILES} images for each game.`;

/** Makes room for one file, and gives back where the browser puts it. */
export async function startUpload(who: string, { kind, name, type, bytes, game }: Want) {
  const problem = fileProblem(name, type, bytes, kind);
  if (problem) return { problem };
  if (kind === 'rank_proof' && !await db().begin((tx) => proving(tx, who, game))) return { problem: CLOSED };
  const id = crypto.randomUUID(), url = await files().door(raw(id));
  await db()`insert into uploads (id, owner_id, kind, path, mime, bytes, file_name, check_status, coach_game_id) values (${id}, ${who}, ${kind}, ${raw(id)}, ${type}, ${bytes}, ${name}, 'private', ${game ?? null})`;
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
  const clean = await inTurn(async () => cleaned(await store.read(raw(id))));
  if (!clean || !TYPES[u.kind][clean.mime]) return no(`We couldn’t open ${u.name}. Save it again as a ${u.kind === 'evidence' ? 'JPG, PNG or PDF' : 'JPG or PNG'}, then add it.`);
  const path = `checked/${id}.${FILE_TYPES[clean.mime]}`;
  await store.write(path, clean.body, clean.mime);
  const problem = await db().begin(async (tx) => {
    const [row] = await tx<{ game: string | null }[]>`select coach_game_id as game from uploads where id = ${id}`;
    if (u.kind === 'rank_proof') {
      if (!await proving(tx, who, row?.game)) return CLOSED;
      const [has] = await tx<{ n: number }[]>`select count(*)::int as n from uploads where coach_game_id = ${row!.game} and ready_at is not null and id <> ${id}`;
      if (has!.n >= MOST_FILES) return FULL;
    }
    await tx`update uploads set path = ${path}, mime = ${clean.mime}, bytes = ${clean.body.length}, ready_at = now() where id = ${id} and ready_at is null and check_status <> 'refused'`;
    return null;
  }) as string | null;
  await store.remove(problem ? [raw(id), path] : [raw(id)]);
  return problem;
}
const CLOSED = 'Your application can’t be changed right now. Open it again to see how it stands.';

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
  const sql = db(), old = await sql<{ id: string; path: string }[]>`
    select id, path from uploads u where created_at < now() - ${UNUSED} * interval '1 millisecond' and check_status <> 'passed' and (ready_at is null or kind = 'evidence')
      and not exists (select from dispute_files f where f.upload_id = u.id) limit 50`;
  if (old.length) { await files().remove(old.flatMap((u) => [u.path, raw(u.id)])); await sql`delete from uploads where id = any(${old.map((u) => u.id)})`; }
  const late = await sql<{ id: string }[]>`select id from uploads where ready_at is not null and swept_at is null and created_at < now() - ${DOOR_SHUT} * interval '1 millisecond' limit 50`;
  if (late.length) { await files().remove(late.map((u) => raw(u.id))); await sql`update uploads set swept_at = now() where id = any(${late.map((u) => u.id)})`; }
}
