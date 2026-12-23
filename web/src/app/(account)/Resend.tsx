'use client';
import { useEffect, useState, useTransition } from 'react';
import { TextButton } from '@/components/Button';
import s from './account.module.css';

/** "Send another", which waits its turn. `action` returns an error to show, or nothing. */
export function Resend({ wait, label, action }: { wait: number; label: string; action: () => Promise<string | undefined> }) {
  const [until, setUntil] = useState<number | null>(null), [left, setLeft] = useState(Math.ceil(wait / 1000));
  const [said, setSaid] = useState<string>(), [busy, start] = useTransition();
  useEffect(() => {
    const end = until ?? Date.now() + wait, tick = () => setLeft(Math.max(0, Math.ceil((end - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [until, wait]);
  const send = () => start(async () => {
    const error = await action();
    setSaid(error ?? 'Sent. It can take a minute to arrive.');
    if (!error) setUntil(Date.now() + wait);
  });
  return (
    <div className={s.resend}>
      {left > 0 ? <p>You can ask for another in {left} {left === 1 ? 'second' : 'seconds'}.</p> : <p><TextButton onClick={send} disabled={busy}>{busy ? 'Sending…' : label}</TextButton></p>}
      <p role="status">{said}</p>
    </div>
  );
}
