import { createHmac } from 'node:crypto';
import { db } from '../db';
import { MINUTE } from '../time';
import type { Bucket, Files } from './files';
import { standInsAllowed } from './standin';

const sign = (what: string) => createHmac('sha256', 'harbourly-test').update(what).digest('hex').slice(0, 32);
const address = (can: 'put' | 'get', path: string, saveAs = '') => { const until = Date.now() + MINUTE; return `/test-files/${path}?${new URLSearchParams({ can, until: `${until}`, as: saveAs, sig: sign([can, path, until, saveAs].join('|')) })}`; };

/** Pretends to be Supabase Storage, in the local database. The browser's half is /test-files, and /test-images for what anyone may see. Never runs on the live site. */
export function standInFiles(bucket: Bucket = 'evidence'): Files {
  if (!standInsAllowed()) throw new Error('The file stand-in cannot run here');
  const sql = db(), at = (path: string) => (bucket === 'images' ? `images/${path}` : path);
  return {
    door: async (path) => address('put', at(path)),
    size: async (path) => (await sql<{ n: number }[]>`select length(body) as n from standin.files where path = ${at(path)}`)[0]?.n ?? null,
    async read(path) { const [f] = await sql<{ body: Buffer }[]>`select body from standin.files where path = ${at(path)}`; if (!f) throw new Error('No such file'); return f.body; },
    async write(path, body, mime) { await sql`insert into standin.files (path, mime, body) values (${at(path)}, ${mime}, ${body}) on conflict (path) do update set mime = excluded.mime, body = excluded.body`; },
    async remove(paths) { await sql`delete from standin.files where path = any(${paths.map(at)})`; },
    link: async (path, saveAs) => address('get', at(path), saveAs),
  };
}
/** Whether an address handed out above is still good for this. */
export function openDoor(can: 'put' | 'get', path: string, q: URLSearchParams) {
  if (!standInsAllowed()) return false;
  const until = Number(q.get('until')), saveAs = q.get('as') ?? '';
  return q.get('can') === can && until > Date.now() && q.get('sig') === sign([can, path, until, saveAs].join('|'));
}
