import { createClient } from '@supabase/supabase-js';
import { standInFiles } from './files.standin';
import { pick } from './standin';

/** Private files. Browsers send them straight here, because a request to our own site may only be 4.5 MB on Vercel. */
export type Files = {
  /** A web address the browser can PUT one new file to, for a short time. */
  door(path: string): Promise<string>;
  /** The file's size, or null if there is none. */
  size(path: string): Promise<number | null>;
  read(path: string): Promise<Buffer>;
  write(path: string, body: Buffer, mime: string): Promise<void>;
  /** Fine if they aren't there. */
  remove(paths: string[]): Promise<void>;
  /** A web address that shows the file for a minute, or saves it under `saveAs`. */
  link(path: string, saveAs?: string): Promise<string>;
};
const BUCKET = 'evidence';

/** Supabase Storage. The bucket is private and has no access rules, so only our secret key can open it. */
export function files(): Files {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
  return pick('Supabase Storage', { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key }, () => supabaseFiles(url!, key!), standInFiles);
}
export function supabaseFiles(url: string, key: string): Files {
  const bucket = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from(BUCKET);
  const got = <T>({ data, error }: { data: T | null; error: Error | null }): T => { if (error || data === null) throw error ?? new Error('Storage gave no answer'); return data; };
  return {
    door: async (path) => got(await bucket.createSignedUploadUrl(path)).signedUrl,
    async size(path) {
      const { data, error } = await bucket.info(path);
      if (error && [400, 404].includes(Number((error as { status?: number }).status))) return null;
      return got({ data, error }).size ?? null;
    },
    read: async (path) => Buffer.from(await got(await bucket.download(path)).arrayBuffer()),
    async write(path, body, mime) { got(await bucket.upload(path, body, { contentType: mime, upsert: true })); },
    async remove(paths) { got(await bucket.remove(paths)); },
    link: async (path, saveAs) => got(await bucket.createSignedUrl(path, 60, saveAs ? { download: saveAs } : undefined)).signedUrl,
  };
}
