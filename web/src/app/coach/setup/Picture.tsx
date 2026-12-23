'use client';
import { useRouter } from 'next/navigation';
import { useRef, useState, type ReactNode } from 'react';
import { Button, TextButton } from '@/components/Button';
import f from '@/components/Field.module.css';
import { Icon } from '@/components/Icon';
import { upload } from '@/components/upload';
import { fileProblem, TYPES, type Public } from '@/lib/evidence';
import s from '../coach.module.css';
import { move as moveTo, takeDown } from './actions';

/** Chooses pictures and sends each off to be checked. A new one shows once it has passed; until then the old one stays. */
export function usePictures(kind: Public, room = 1) {
  const router = useRouter(), input = useRef<HTMLInputElement>(null), [checking, setChecking] = useState<string[]>([]), [problems, setProblems] = useState<string[]>([]), [removing, setRemoving] = useState<string>(), place = useRef<string>(undefined);
  const choose = async (list: FileList) => {
    const replaces = place.current, most = replaces ? 1 : room; place.current = undefined;
    const files = [...list], bad: string[] = [], good = files.filter((x) => { const p = fileProblem(x.name, x.type, x.size, kind); if (p) bad.push(p); return !p; });
    if (good.length > most) bad.push(replaces ? 'Choose one image to take its place.' : `Only ${most === 1 ? 'one more image fits' : `${most} more images fit`}, so the rest were left out.`);
    if (input.current) input.current.value = '';
    const now = good.slice(0, most); setProblems(bad); setChecking(now.map((x) => x.name));
    for (const x of now) {
      const r = await upload(x, kind, { replaces });
      if ('problem' in r) setProblems((p) => [...p, r.problem]); else router.refresh();
      setChecking((all) => all.slice(1));
    }
  };
  const remove = async (id?: string) => { setRemoving(id ?? kind); setProblems([]); const r = await takeDown(kind, id).catch(() => ({ error: 'We couldn’t remove that. Check your connection, then try again.' })); if (r.error) setProblems([r.error]); setRemoving(undefined); };
  const move = async (id: string, by: 1 | -1) => { setRemoving(id); setProblems([]); const r = await moveTo(id, by).catch(() => ({ error: 'We couldn’t move that. Check your connection, then try again.' })); if (r.error) setProblems([r.error]); setRemoving(undefined); };
  /** Asks for one image to take the place of this one, which stays up until the new one has passed. */
  const replace = (id: string) => { place.current = id; if (input.current) input.current.multiple = false; input.current?.click(); };
  const busy = checking.length > 0;
  const chooser = (label: string, name: string, multiple = false): ReactNode => <>
    <input ref={input} type="file" className="sr" tabIndex={-1} aria-label={name} multiple={multiple} accept={Object.keys(TYPES[kind]).join()} disabled={busy} onChange={(e) => e.target.files?.length && void choose(e.target.files)} />
    <Button look="secondary" small busy={busy} onClick={() => { place.current = undefined; if (input.current) input.current.multiple = multiple; input.current?.click(); }}>{!busy && <Icon name="upload" size={17} />}{busy ? 'Checking…' : label}</Button>
  </>;
  const told = <div role="status" className={s.problems}>{problems.map((p) => <p key={p} className={f.error}><Icon name="alert-circle" size={16} />{p}</p>)}</div>;
  return { checking, busy, remove, removing, move, replace, chooser, told };
}

/** A photo or a banner: how it looks now, and a way to change it. */
export function Picture({ kind, title, hint, now, children }: { kind: 'avatar' | 'banner'; title: string; hint: string; now: string | null; children: ReactNode }) {
  const { busy, remove, removing, chooser, told } = usePictures(kind), what = kind === 'avatar' ? 'photo' : 'banner';
  return (
    <section className={s.picture} aria-label={title}>
      <h2 className={s.title}>{title}</h2>
      {children}
      <div className={s.buttons}>{chooser(now ? `Change ${what}` : `Add a ${what}`, `Choose a ${what}`)}{now && <TextButton quiet disabled={busy || !!removing} onClick={() => void remove()}>{removing ? 'Removing…' : `Remove ${what}`}</TextButton>}</div>
      {told}
      <p className={f.hint}>{hint}</p>
    </section>
  );
}
