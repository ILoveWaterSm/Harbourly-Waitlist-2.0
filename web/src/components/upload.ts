import type { Kind } from '@/lib/evidence';

export type Sent = { id: string } | { problem: string };
const broken = (name: string) => ({ problem: `We couldn’t add ${name}. Check your connection, then add it again.` });
/** Sends one file from the browser: asks where to put it, puts it there, and has it checked. Gives back its id, or what's wrong with it. */
export async function upload(file: File, kind: Kind, more: { game?: string; replaces?: string } = {}): Promise<Sent> {
  const post = async (url: string, body: object) => { const r = await fetch(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }); return await r.json() as { id?: string; url?: string; problem?: string | null }; };
  try {
    const place = await post('/api/uploads', { ...more, kind, name: file.name, type: file.type, bytes: file.size });
    if (place.problem) return { problem: place.problem };
    if (!place.url || !(await fetch(place.url, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } })).ok) return broken(file.name);
    const checked = await post(`/api/uploads/${place.id}`, {});
    return checked.problem === null ? { id: place.id! } : checked.problem ? { problem: checked.problem } : broken(file.name);
  } catch { return broken(file.name); }
}
