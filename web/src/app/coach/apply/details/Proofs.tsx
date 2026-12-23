'use client';
import { useId, useRef, useState } from 'react';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { upload } from '@/components/upload';
import type { AppliedGame, Proof } from '@/lib/application';
import { fileProblem, MOST_FILES, TYPES } from '@/lib/evidence';
import f from '@/components/Field.module.css';
import s from '../../coach.module.css';

/** The screenshots behind one rank. Each is sent as soon as it's chosen, and stays with the draft. `drop` takes one away. */
export function Proofs({ game, drop: dropProof, error, onChange, busy }: { game: Pick<AppliedGame, 'id' | 'name' | 'proofs'>; drop: (id: string) => Promise<{ done?: boolean; error?: string }>; error?: string; onChange: (edit: (all: Proof[]) => Proof[]) => void; busy: (yes: boolean) => void }) {
  const [coming, setComing] = useState<string[]>([]), [problems, setProblems] = useState<string[]>([]), [going, setGoing] = useState<string[]>([]), input = useRef<HTMLInputElement>(null), id = useId();
  const n = game.proofs.length + coming.length, wrong = [...problems, ...(error && !problems.length ? [error] : [])];
  const choose = async (list: FileList) => {
    const files = [...list], bad = files.map((x) => fileProblem(x.name, x.type, x.size, 'rank_proof')).filter((x) => x !== null), good = files.filter((x) => !fileProblem(x.name, x.type, x.size, 'rank_proof')), room = MOST_FILES - n;
    if (good.length > room) bad.push(`You can add up to ${MOST_FILES} images for each game, so ${good.length - room === 1 ? 'one was' : `${good.length - room} were`} left out.`);
    if (input.current) input.current.value = '';
    const now = good.slice(0, Math.max(0, room)); setProblems(bad); setComing(now.map((x) => x.name)); busy(true);
    for (const x of now) {                       // one at a time: checking one is a lot of work
      const r = await upload(x, 'rank_proof', { game: game.id });
      if ('id' in r) onChange((all) => [...all, { id: r.id, name: x.name }]); else setProblems((p) => [...p, r.problem]);
      setComing((all) => all.slice(1));
    }
    busy(false);
  };
  const drop = async (p: Proof) => {
    setGoing((g) => [...g, p.id]); setProblems([]);
    const r = await dropProof(p.id).catch(() => null);
    if (r?.done) onChange((all) => all.filter((x) => x.id !== p.id)); else setProblems([r?.error ?? `We couldn’t remove ${p.name}. Try again.`]);
    setGoing((g) => g.filter((x) => x !== p.id));
  };
  return (
    <div className={f.field} role="group" aria-labelledby={`${id}l`}>
      <p className={f.label} id={`${id}l`}>Proof of your rank</p>
      {n > 0 && <ul className={s.proofs}>
        {game.proofs.map((p) => <li key={p.id}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <a href={`/api/uploads/${p.id}`} target="_blank" rel="noopener" aria-label={`Open ${p.name}`}><img src={`/api/uploads/${p.id}`} alt="" /></a>
          <span>{p.name}</span><button type="button" disabled={going.includes(p.id)} aria-label={`Remove ${p.name}`} onClick={() => void drop(p)}><Icon name="close" size={18} /></button></li>)}
        {coming.map((name, i) => <li key={name + i}><i><Icon name="image" size={18} /></i><span>{name}<small>Adding…</small></span></li>)}
      </ul>}
      {n < MOST_FILES && <div><input ref={input} type="file" id={`${id}i`} className="sr" tabIndex={-1} aria-label={`Add screenshots for ${game.name}`} multiple accept={Object.keys(TYPES.rank_proof).join()} disabled={coming.length > 0} onChange={(e) => e.target.files?.length && void choose(e.target.files)} />
        <Button look="secondary" small disabled={coming.length > 0} aria-invalid={!!error || undefined} aria-describedby={`${id}h`} onClick={() => input.current?.click()}><Icon name="upload" size={17} />{n ? 'Add another screenshot' : 'Add screenshots'}</Button></div>}
      <div role="status" className={s.problems}>{wrong.map((p) => <p key={p} className={f.error}><Icon name="alert-circle" size={16} />{p}</p>)}</div>
      <p className={f.hint} id={`${id}h`}>{n > 0 && `${n} of ${MOST_FILES} added. `}Show your username and rank in the same picture. JPG, PNG or WebP, up to 10 MB.</p>
    </div>
  );
}
