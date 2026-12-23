'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Icon } from './Icon';
import s from './HoldClock.module.css';

const two = (n: number) => String(n).padStart(2, '0');
/** Counts down a held time. `left` comes from the server, so a wrong clock on this device doesn't matter. At zero the page asks the server again. */
export function HoldClock({ left, soon, label, soonLabel }: { left: number; soon: number; label: string; soonLabel: string }) {
  const router = useRouter(), [ms, setMs] = useState(left);
  useEffect(() => {
    const end = Date.now() + left; let asked = 0;
    const tick = () => {
      const now = end - Date.now(); setMs(Math.max(0, now));
      if (now <= 0 && Date.now() - asked > 3000) { asked = Date.now(); router.refresh(); }
    };
    tick();
    const t = setInterval(tick, 500);
    return () => clearInterval(t);
  }, [left, router]);
  const low = ms <= soon, sec = Math.ceil(ms / 1000);
  return (
    <div className={low ? `${s.hold} ${s.low}` : s.hold}>
      <Icon name="clock" /><p role={low ? 'alert' : undefined}>{low ? soonLabel : label}</p>
      <span className={s.clock} role="timer" aria-label="Time left to pay">{two(Math.floor(sec / 60))}:{two(sec % 60)}</span>
    </div>
  );
}
