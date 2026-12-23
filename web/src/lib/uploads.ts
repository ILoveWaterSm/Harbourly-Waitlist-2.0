import 'server-only';
import sharp from 'sharp';
import { db, readAs, type Tx } from './db';
import { FILE_TYPES, fileProblem, LARGEST_FILE, MOST_FILES } from './evidence';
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

/** Makes room for one file, and gives back where the browser puts it. */
export async function startUpload(who: string, name: string, type: string, bytes: number) {
  const problem = fileProblem(name, type, bytes);
  if (problem) return { problem };
  const id = crypto.randomUUID(), url = await files().door(raw(id));
  await db()`insert into uploads (id, owner_id, kind, path, mime, bytes, file_name, check_status) values (${id}, ${who}, 'evidence', ${raw(id)}, ${type}, ${bytes}, ${name}, 'private')`;
  return { id, url };
}

/**
 * Checks a file once it has arrived, by looking at what it is rather than what it's called. Pictures are drawn again, which leaves behind
 * where and with what they were taken. Gives back what's wrong with it, or null once it can be used.
 */
export async function finishUpload(who: string, id: string): Promise<string | null> {
  if (!UUID.test(id)) return GONE;
  const [u] = await db()<{ name: string; mime: string; ready: boolean }[]>`select file_name as name, mime, ready_at is not null as ready from uploads where id = ${id} and owner_id = ${who} and kind = 'evidence'`;
  if (!u) return GONE;
  if (u.ready) return null;
  const store = files(), size = await store.size(raw(id)), no = async (why: string) => { await store.remove([raw(id)]); return why; };   // its row goes with the unused ones
  if (size === null) return `${u.name} didn’t arrive. Add it again.`;
  if (size > LARGEST_FILE) return no(fileProblem(u.name, u.mime, size)!);
  const clean = await inTurn(async () => cleaned(await store.read(raw(id))));
  if (!clean) return no(`We couldn’t open ${u.name}. Save it again as a JPG, PNG or PDF, then add it.`);
  const path = `checked/${id}.${FILE_TYPES[clean.mime]}`;
  await store.write(path, clean.body, clean.mime);
  await db()`update uploads set path = ${path}, mime = ${clean.mime}, bytes = ${clean.body.length}, ready_at = now() where id = ${id} and ready_at is null`;
  await store.remove([raw(id)]);
  return null;
}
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
  const [f] = await readAs(who, (tx) => tx<{ path: string; mime: string; name: string }[]>`select path, mime, file_name as name from uploads where id = ${id} and kind = 'evidence' and ready_at is not null`);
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

/** For the timed job: files that were added but never sent, and whatever was put at a used one's address after we'd looked. */
export async function dropUnused() {
  const sql = db(), old = await sql<{ id: string; path: string }[]>`
    select id, path from uploads u where kind = 'evidence' and created_at < now() - ${UNUSED} * interval '1 millisecond' and not exists (select from dispute_files f where f.upload_id = u.id) limit 50`;
  if (old.length) { await files().remove(old.flatMap((u) => [u.path, raw(u.id)])); await sql`delete from uploads where id = any(${old.map((u) => u.id)})`; }
  const late = await sql<{ id: string }[]>`select id from uploads where kind = 'evidence' and ready_at is not null and swept_at is null and created_at < now() - ${DOOR_SHUT} * interval '1 millisecond' limit 50`;
  if (late.length) { await files().remove(late.map((u) => raw(u.id))); await sql`update uploads set swept_at = now() where id = any(${late.map((u) => u.id)})`; }
}
