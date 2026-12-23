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
/** `evidence` is private: only our secret key opens it. `images` is public, and holds only what passed the image check. */
export type Bucket = 'evidence' | 'images';

/** Supabase Storage. Neither bucket has access rules, so only our secret key can write. */
export function files(bucket: Bucket = 'evidence'): Files {
  const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, NEXT_PUBLIC_IMAGES_URL: shown } = process.env;
  return pick('Supabase Storage', { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key, ...(bucket === 'images' && { NEXT_PUBLIC_IMAGES_URL: shown }) }, () => supabaseFiles(url!, key!, bucket), () => standInFiles(bucket));
}
export function supabaseFiles(url: string, key: string, name: Bucket = 'evidence'): Files {
  const bucket = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }).storage.from(name);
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
