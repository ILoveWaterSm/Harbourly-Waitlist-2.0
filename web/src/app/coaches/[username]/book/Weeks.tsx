'use client';
import type { ComponentProps, ReactNode } from 'react';
import { Card } from '@/components/Card';
import { Icon } from '@/components/Icon';
import type { Week } from '@/lib/time';
import s from './page.module.css';

/** Free times, a week on show at once. `input` makes each time a radio (booking) or a checkbox (offering times). `empty` is shown when the week has none. */
export function Weeks({ weeks, shown, show, zone, input, empty }: {
  weeks: Week[]; shown: number; show: (n: number) => void; zone: string; input: (at: string) => ComponentProps<'input'>; empty: ReactNode;
}) {
  const week = weeks[Math.min(shown, weeks.length - 1)]!;
  return (
    <Card flush>
      <div className={s.week}>
        <button type="button" className={s.turn} aria-label="Earlier times" disabled={shown === 0} onClick={() => show(shown - 1)}><Icon name="chevron-left" /></button>
        <p aria-live="polite"><b>{week.label}</b><span>Times in {zone}</span></p>
        <button type="button" className={s.turn} aria-label="Later times" disabled={shown >= weeks.length - 1} onClick={() => show(shown + 1)}><Icon name="chevron-right" /></button>
      </div>
      {week.free > 0 ? (
        <ul>{week.days.map((d) => (
          <li key={d.label} className={s.day}>
            <span className={s.date}>{d.label}</span>
            {d.times.length === 0 ? <span className={s.none}>No free times</span> : (
              <div className={s.times} role="group" aria-label={d.label}>{d.times.map((t) => (
                <label key={t.at} className={s.time}><input {...input(t.at)} value={t.at} aria-label={`${d.label}, ${t.clock}`} /><span>{t.clock}</span></label>
              ))}</div>
            )}
          </li>
        ))}</ul>
      ) : <div className={s.empty}>{empty}</div>}
    </Card>
  );
}
