'use client';
import { useActionState, useState } from 'react';
import type { FormState } from '@/app/(account)/actions';
import { useForm } from '@/app/(account)/useForm';
import { Button, ButtonLink } from '@/components/Button';
import { CountedField } from '@/components/CountedField';
import { Choice, FieldGroup } from '@/components/Field';
import { Icon } from '@/components/Icon';
import { Notice } from '@/components/Notice';
import type { Week } from '@/lib/time';
import { Weeks } from '../coaches/[username]/book/Weeks';
import s from './sessions.module.css';

/** One button that does one thing, and says so if it can't. */
export function Act({ action, label, busyLabel, look }: { action: (state: FormState, form: FormData) => Promise<FormState>; label: string; busyLabel: string; look?: 'primary' | 'secondary' | 'warning' }) {
  const [state, go, busy] = useActionState(action, {});
  return <form action={go} className={s.act}>{state.error && <Notice warn>{state.error}</Notice>}<Button type="submit" look={look} busy={busy}>{busy ? busyLabel : label}</Button></form>;
}

const STARS = ['1 star', '2 stars', '3 stars', '4 stars', '5 stars'];
/** Stars and a few words. The stars are ordinary radio buttons, so they work from the keyboard. */
export function ReviewForm({ action, longest, until }: { action: (state: FormState, form: FormData) => Promise<FormState>; longest: number; until: string }) {
  const { state, busy, problems, form } = useForm<FormState>(action), [picked, pick] = useState(0);
  return (
    <form {...form} className={s.answer}>
      {state.error && <Notice warn>{state.error}</Notice>}
      <FieldGroup label="Your rating" name="stars" error={problems.stars}>
        <div className={s.stars}>
          {STARS.map((name, i) => <label key={name} className={i < picked ? s.lit : undefined}><input type="radio" name="stars" value={i + 1} aria-label={name} aria-invalid={!!problems.stars || undefined} onChange={() => pick(i + 1)} /><Icon name="star" size={30} fill={i < picked} /></label>)}
          <span aria-hidden="true">{picked > 0 && `${picked} out of 5`}</span>
        </div>
      </FieldGroup>
      <CountedField label="Your review" optional name="body" max={longest} rows={4} error={problems.body} hint="What did you work on, and did it help?" />
      <p>Reviews can’t be edited once posted. You can review until {until}.</p>
      <div className={s.buttons}><Button type="submit" busy={busy}>{busy ? 'Posting…' : 'Post review'}</Button></div>
    </form>
  );
}

/** The times someone offered: choose one, or decline them all. */
export function AnswerForm({ action, times }: { action: (state: FormState, form: FormData) => Promise<FormState>; times: { at: string; label: string; late: boolean }[] }) {
  const [state, go, busy] = useActionState(action, {}), [picked, pick] = useState('');
  return (
    <form action={go} className={s.answer}>
      {state.error && <Notice warn>{state.error}</Notice>}
      <fieldset className={s.options}><legend className="sr">New times</legend>
        {times.map((t) => <Choice key={t.at} name="at" value={t.at} title={t.label} disabled={t.late} checked={picked === t.at} onChange={() => pick(t.at)}>{t.late && 'Too close to the start now'}</Choice>)}
      </fieldset>
      <div className={s.buttons}>
        <Button type="submit" busy={busy} disabled={!picked}>Move to this time</Button>
        <Button type="submit" look="secondary" name="decline" value="1" disabled={busy}>Decline</Button>
      </div>
    </form>
  );
}

/** Up to three of the coach's free times to offer. */
export function MoveForm({ action, weeks, zone, names, most, back, children }: {
  action: (state: FormState, form: FormData) => Promise<FormState>; weeks: Week[]; zone: string; names: Record<string, string>; most: number; back: string; children: React.ReactNode;
}) {
  const { state, busy, form } = useForm<FormState>(action), first = Math.max(0, weeks.findIndex((w) => w.free > 0));
  const [shown, show] = useState(first), [chosen, choose] = useState<string[]>([]);
  // A time that has just been taken leaves the list, and the choice with it.
  const picked = chosen.filter((t) => names[t]).sort(), full = picked.length >= most, next = weeks.findIndex((w, i) => i > shown && w.free > 0);
  return (
    <form {...form} className={s.answer}>
      <Weeks weeks={weeks} shown={shown} show={show} zone={zone}
        input={(t) => ({ type: 'checkbox', checked: picked.includes(t), disabled: full && !picked.includes(t), onChange: () => choose(picked.includes(t) ? picked.filter((x) => x !== t) : [...picked, t]) })}
        empty={<><h3>No free times these days</h3>{next > 0 && <Button look="secondary" small onClick={() => show(next)}>Go to {weeks[next]!.label}</Button>}</>} />
      {picked.map((t) => <input key={t} type="hidden" name="at" value={t} />)}
      <div role="status" className={s.text}>
        <p>{picked.length} of {most} chosen</p>
        {picked.length > 0 && <ul className={s.times}>{picked.map((t) => <li key={t}>{names[t]}</li>)}</ul>}
      </div>
      {children}
      {state.error && <Notice warn>{state.error}</Notice>}
      <div className={s.buttons}>
        <Button type="submit" busy={busy} disabled={!picked.length}>{busy ? 'Sending…' : 'Send request'}</Button>
        <ButtonLink look="secondary" scroll={false} href={back}>Keep current time</ButtonLink>
      </div>
    </form>
  );
}
