'use client';
import { useState } from 'react';
import type { FormState } from '@/app/(account)/actions';
import { useForm } from '@/app/(account)/useForm';
import { TextButton } from '@/components/Button';
import { Card } from '@/components/Card';
import { select } from '@/components/Field';
import { Icon } from '@/components/Icon';
import { Notice } from '@/components/Notice';
import { clockOf, WEEK, type Range } from '@/lib/profile-rules';
import s from '../coach.module.css';
import { hours } from './actions';
import { Save } from './Save';

const USUAL: Range = { from: 18, to: 22 };
/** The week, day by day: from one hour until another, as many times as they like. */
export function HoursForm({ first, zone, live }: { first: Record<string, Range[]>; zone: string; live?: boolean }) {
  const { state, busy, problems, touch, saved, form } = useForm<FormState>(hours), [week, setWeek] = useState(first), [copied, setCopied] = useState('');
  const put = (day: number, ranges: Range[]) => { setWeek({ ...week, [day]: ranges }); setCopied(''); touch(); };
  /** The next free stretch after the last one, or a usual evening for an empty day. */
  const next = (r: Range[]): Range | null => { if (!r.length) return USUAL; const from = Math.max(...r.map((x) => x.to)) + 1; return from < 24 ? { from, to: Math.min(24, from + 2) } : null; };
  const total = WEEK.reduce((n, [, d]) => n + new Set(week[d]!.flatMap((r) => Array.from({ length: r.to - r.from }, (_, i) => r.from + i))).size, 0);
  return (
    <form {...form} className={s.form}>
      {state.error && <Notice warn>{state.error}</Notice>}
      <div className={s.part}>
        <Card flush lit><ul className={s.week}>{WEEK.map(([name, day]) => {
          const ranges = week[day]!, more = next(ranges);
          return (
            <li key={day}><h2>{name}</h2>
              <div className={s.ranges}>
                {!ranges.length && <p className={s.none}>Not available</p>}
                {ranges.map((r, i) => (
                  <div key={i} className={s.range} role="group" aria-label={`${name}, hours ${i + 1}`}>
                    <input type="hidden" name="range" value={`${day}-${r.from}-${r.to}`} />
                    <select className={select} aria-label="From" value={r.from} onChange={(e) => { const from = +e.target.value; put(day, ranges.map((x, k) => (k === i ? { from, to: Math.max(x.to, from + 1) } : x))); }}>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{clockOf(h)}</option>)}</select>
                    <span>to</span>
                    <select className={select} aria-label="Until" value={r.to} onChange={(e) => put(day, ranges.map((x, k) => (k === i ? { ...x, to: +e.target.value } : x)))}>{Array.from({ length: 24 - r.from }, (_, h) => r.from + h + 1).map((h) => <option key={h} value={h}>{clockOf(h)}</option>)}</select>
                    <button type="button" className={s.drop} aria-label={`Remove these hours on ${name}`} onClick={() => put(day, ranges.filter((_, k) => k !== i))}><Icon name="close" size={18} /></button>
                  </div>
                ))}
                <div className={s.buttons}>{more && <TextButton aria-label={`Add hours on ${name}`} onClick={() => put(day, [...ranges, more])}>Add hours</TextButton>}
                  {ranges.length > 0 && <TextButton quiet aria-label={`Copy ${name} to every day`} onClick={() => { setWeek(Object.fromEntries(WEEK.map(([, d]) => [d, ranges]))); setCopied(name); touch(); }}>Copy to every day</TextButton>}</div>
              </div>
            </li>
          );
        })}</ul></Card>
        {problems.hours && !total && <p className={s.wrong} role="alert" tabIndex={-1}><Icon name="alert-circle" size={16} />{problems.hours}</p>}
        <p className={s.text} role="status">{copied && `${copied}’s hours are now on every day. `}{total === 1 ? '1 hour' : `${total} hours`} a week, in your time ({zone}). Gamers see them in theirs.</p>
      </div>
      {live && <p className={s.text}>Changing your hours doesn’t change sessions that are already booked.</p>}
      <Save busy={busy} saved={saved} live={live} />
    </form>
  );
}
