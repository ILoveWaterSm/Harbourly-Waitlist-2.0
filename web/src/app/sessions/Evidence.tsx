'use client';
import { useId, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { FILE_TYPES, fileProblem, megabytes, MOST_FILES } from '@/lib/evidence';
import f from '@/components/Field.module.css';
import s from './sessions.module.css';

type Added = { key: string; name: string; bytes: number; id?: string };
const BROKEN = (name: string) => `We couldn’t add ${name}. Check your connection, then add it again.`;

/** Up to five pictures or PDFs. Each is sent as soon as it's chosen; the form carries only their ids. `waiting` says whether one is still on its way. */
export function Evidence({ hint, waiting }: { hint?: string; waiting: (yes: boolean) => void }) {
  const [added, setAdded] = useState<Added[]>([]), [problems, setProblems] = useState<string[]>([]), input = useRef<HTMLInputElement>(null), id = useId(), busy = useRef(0);
  const send = async (file: globalThis.File): Promise<string | null> => {
    const key = crypto.randomUUID(), drop = () => setAdded((all) => all.filter((a) => a.key !== key));
    setAdded((all) => [...all, { key, name: file.name, bytes: file.size }]);
    try {
      const post = async (url: string, body: object) => { const r = await fetch(url, { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }); return await r.json() as { id?: string; url?: string; problem?: string | null }; };
      const place = await post('/api/uploads', { name: file.name, type: file.type, bytes: file.size });
      if (place.problem) { drop(); return place.problem; }
      if (!place.url || !(await fetch(place.url, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } })).ok) { drop(); return BROKEN(file.name); }
      const checked = await post(`/api/uploads/${place.id}`, {});
      if (checked.problem !== null) { drop(); return checked.problem ?? BROKEN(file.name); }
      setAdded((all) => all.map((a) => (a.key === key ? { ...a, id: place.id } : a)));
      return null;
    } catch { drop(); return BROKEN(file.name); }
  };
  const choose = async (list: FileList) => {
    const files = [...list], bad = files.map((x) => fileProblem(x.name, x.type, x.size)).filter((x) => x !== null), good = files.filter((x) => !fileProblem(x.name, x.type, x.size)), room = MOST_FILES - added.length;
    if (good.length > room) bad.push(`You can add up to ${MOST_FILES} files, so ${good.length - room === 1 ? 'one was' : `${good.length - room} were`} left out.`);
    setProblems(bad); if (input.current) input.current.value = '';
    busy.current++; waiting(true);
    const more: string[] = [];
    for (const x of good.slice(0, room)) { const problem = await send(x); if (problem) more.push(problem); }   // one at a time: checking one is a lot of work
    if (more.length) setProblems((p) => [...p, ...more]);
    if (--busy.current === 0) waiting(false);
  };
  return (
    <div className={f.field} role="group" aria-labelledby={`${id}l`}>
      <p className={f.label} id={`${id}l`}>Evidence <span className={f.optional}>(optional)</span></p>
      {added.length > 0 && <ul className={s.added}>{added.map((a) => (
        <li key={a.key}><Icon name={/\.pdf$/i.test(a.name) ? 'file' : 'image'} size={18} /><span>{a.name}<small>{a.id ? megabytes(a.bytes) : 'Adding…'}</small></span>
          {a.id && <><input type="hidden" name="file" value={a.id} /><button type="button" aria-label={`Remove ${a.name}`} onClick={() => { setAdded((all) => all.filter((x) => x.key !== a.key)); setProblems([]); }}><Icon name="close" size={18} /></button></>}</li>
      ))}</ul>}
      {added.length < MOST_FILES && <div><input ref={input} type="file" id={`${id}i`} className="sr" tabIndex={-1} aria-label="Add files" multiple accept={Object.keys(FILE_TYPES).join()} onChange={(e) => e.target.files?.length && void choose(e.target.files)} />
        <Button look="secondary" small aria-describedby={`${id}h`} onClick={() => input.current?.click()}><Icon name="upload" size={17} />{added.length ? 'Add another file' : 'Add screenshots or PDFs'}</Button></div>}
      <div role="status" className={s.problems}>{problems.map((p) => <p key={p} className={f.error}><Icon name="alert-circle" size={16} />{p}</p>)}</div>
      <p className={f.hint} id={`${id}h`}>{added.length > 0 && `${added.length} of ${MOST_FILES} added. `}Up to {MOST_FILES} files: JPG, PNG, WebP or PDF, 10 MB each. For a video clip, paste a link in your description.{hint && ` ${hint}`}</p>
    </div>
  );
}
