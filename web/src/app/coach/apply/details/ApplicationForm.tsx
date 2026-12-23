'use client';
import { useEffect, useRef, useState } from 'react';
import type { FormState } from '@/app/(account)/actions';
import { useForm } from '@/app/(account)/useForm';
import { Button, TextButton } from '@/components/Button';
import { Card } from '@/components/Card';
import { CountedField } from '@/components/CountedField';
import { TextField } from '@/components/Field';
import { Icon } from '@/components/Icon';
import { Notice } from '@/components/Notice';
import { hasChanged, LONGEST, TO_CHANGE, type Answers, type AppliedGame, type Section } from '@/lib/application';
import s from '../../coach.module.css';
import { dropGame, dropProof, keepDraft, pickGame, review } from '../actions';
import { Proofs } from './Proofs';

const PAUSE = 800;
type Props = { first: Answers; all: { id: string; name: string }[]; flagged: Section | 'any' | null; sent: Record<Section, string> | null; wait: string | null };
export function ApplicationForm({ first, all, flagged, sent, wait }: Props) {
  const { state, busy, problems, form } = useForm<FormState>(review), [a, setA] = useState(first), [saving, setSaving] = useState<'' | 'saving' | 'saved' | 'failed'>(''), [working, setWorking] = useState(''), [trouble, setTrouble] = useState<string>(), [adding, setAdding] = useState(0);
  const latest = useRef(first), dirty = useRef(false), running = useRef(false), timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** One save at a time, always of the newest words, so an older one can't land last. */
  const save = async () => {
    clearTimeout(timer.current);
    if (running.current || !dirty.current) return;
    running.current = true; setSaving('saving');
    let ok = true;
    while (dirty.current && ok) {
      dirty.current = false; const now = latest.current;
      ok = !!(await keepDraft({ ranks: Object.fromEntries(now.games.map((g) => [g.id, g.rank])), link: now.link, story: now.story }).catch(() => null))?.done;
      if (!ok) dirty.current = true;
    }
    running.current = false; setSaving(ok ? 'saved' : 'failed');
  };
  const put = (next: Answers) => { latest.current = next; setA(next); };
  const type = (next: Partial<Answers>) => { put({ ...latest.current, ...next }); dirty.current = true; clearTimeout(timer.current); timer.current = setTimeout(() => void save(), PAUSE); };
  const game = (id: string, more: (g: AppliedGame) => Partial<AppliedGame>) => ({ games: latest.current.games.map((g) => (g.id === id ? { ...g, ...more(g) } : g)) });
  useEffect(() => {
    const leave = () => { if (document.visibilityState === 'hidden') void save(); };
    document.addEventListener('visibilitychange', leave);
    return () => { document.removeEventListener('visibilitychange', leave); void save(); };
  }, []);

  /** Adding or removing a game. The list comes back from the server; words typed since stay. */
  const games = async (what: string, ask: Promise<{ done?: AppliedGame[]; error?: string }>) => {
    setWorking(what); setTrouble(undefined);
    const r = await ask.catch(() => null);
    if (r?.done) put({ ...latest.current, games: r.done.map((g) => ({ ...g, rank: latest.current.games.find((x) => x.id === g.id)?.rank ?? g.rank })) });
    else setTrouble(r?.error ?? 'We couldn’t save that. Check your connection, then try again.');
    setWorking('');
  };
  const left = all.filter((g) => !a.games.some((x) => x.gameId === g.id)), changed = hasChanged(a, sent, flagged);
  const mark = (part: Section) => flagged === part && !changed && <p className={s.flagged}><Icon name="alert-circle" size={16} />The team asked you to change this part.</p>;
  return (
    <form {...form} className={s.form} noValidate>
      {state.error && <Notice warn>{state.error}</Notice>}
      <section className={s.part} aria-labelledby="games"><h2 id="games" className={s.title}>Games you coach</h2>
        {mark('games')}
        <p className={s.text}>Add each game you want to coach, with your rank and screenshots that prove it. Gamers see the rank on your profile. Only the team sees the screenshots.</p>
        {a.games.length > 0 && <Card flush lit><ul>{a.games.map((g) => (
          <li key={g.id} className={s.game}>
            <div className={s.gameHead}><h3>{g.name}</h3><TextButton quiet disabled={!!working} aria-label={`Remove ${g.name}`} onClick={() => void games(g.id, dropGame(g.id))}>{working === g.id ? 'Removing…' : 'Remove'}</TextButton></div>
            <TextField label="Rank or top achievement" name={`rank-${g.id}`} maxLength={LONGEST.rank} autoComplete="off" value={g.rank} onChange={(e) => type(game(g.id, () => ({ rank: e.target.value })))} hint="As the game shows it, like Immortal 2 or Mythical Glory, 85 stars." error={problems[`rank-${g.id}`]} />
            <Proofs game={g} drop={dropProof} error={g.proofs.length ? undefined : problems[`proof-${g.id}`]} onChange={(edit) => put({ ...latest.current, ...game(g.id, (x) => ({ proofs: edit(x.proofs) })) })} busy={(yes) => setAdding((n) => n + (yes ? 1 : -1))} />
          </li>
        ))}</ul></Card>}
        {left.length > 0 && <div className={s.picks} role="group" aria-label="Add a game">{left.map((g) => (
          <Button key={g.id} look="secondary" small busy={working === g.id} disabled={!!working} onClick={() => void games(g.id, pickGame(g.id))}><Icon name="plus" size={16} />{g.name}</Button>
        ))}</div>}
        {!a.games.length && problems.games && <p className={s.wrong} role="alert"><Icon name="alert-circle" size={16} />{problems.games}</p>}
        {trouble && <p className={s.wrong} role="alert"><Icon name="alert-circle" size={16} />{trouble}</p>}
      </section>
      <section className={s.part} aria-labelledby="you"><h2 id="you" className={s.title}>About your coaching</h2>
        {mark('link')}
        <TextField label="Marketplace profile" optional name="link" type="url" inputMode="url" autoComplete="url" maxLength={LONGEST.link} value={a.link} onChange={(e) => type({ link: e.target.value })} hint="If you already coach on another site, paste the link to your profile there." error={problems.link} />
        {mark('story')}
        <CountedField label="What made you start coaching?" name="story" max={LONGEST.story} rows={5} defaultValue={first.story} onType={(story) => type({ story })} error={problems.story} hint="A few sentences is plenty. Only the team reads this." />
      </section>
      <div className={s.end}>
        {flagged && !changed && <p className={s.text}>{TO_CHANGE[flagged]} before you send it again.</p>}
        {wait && <p className={s.text}>You can send it again from <b>{wait}</b>.</p>}
        <div className={s.buttons}><Button type="submit" busy={busy} disabled={!changed || !!wait || adding > 0}>{busy ? 'Checking…' : adding > 0 ? 'Adding your screenshots…' : 'Continue'}</Button>
          <p role="status" className={s.saved}>{saving === 'saving' ? 'Saving…' : saving === 'saved' ? 'Draft saved' : saving === 'failed' ? <>Not saved. <TextButton onClick={() => void save()}>Try again</TextButton></> : ''}</p></div>
      </div>
    </form>
  );
}
