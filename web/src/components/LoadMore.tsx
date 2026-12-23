'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useTransition } from 'react';
import { Button } from './Button';
import s from './LoadMore.module.css';

/** Shows the next part of the list with this id, then moves the keyboard to the first new entry (which needs a `data-entry` element). */
export function LoadMore({ list, href, shown, total, label, busyLabel }: { list: string; href: string; shown: number; total: number; label: string; busyLabel: string }) {
  const router = useRouter(), [busy, start] = useTransition(), from = useRef<number | null>(null);
  useEffect(() => {
    if (from.current === null || shown <= from.current) return;
    document.getElementById(list)?.querySelectorAll<HTMLElement>('[data-entry]')[from.current]?.focus({ preventScroll: true });
    from.current = null;
  }, [shown, list]);
  return (
    <div className={s.more}>
      {shown < total && <Button look="secondary" busy={busy} onClick={() => { from.current = shown; start(() => router.replace(href, { scroll: false })); }}>{busy ? busyLabel : label}</Button>}
      <p className={s.count} role="status">{shown < total ? `Showing ${shown} of ${total}` : `Showing all ${total}`}</p>
    </div>
  );
}
