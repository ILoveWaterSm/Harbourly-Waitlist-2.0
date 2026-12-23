'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { formatLeft } from '@/lib/time';

/** "23h 10m", kept current. `left` comes from the server, so a wrong clock here doesn't matter. At zero the page asks the server again. */
export function TimeLeft({ left }: { left: number }) {
  const router = useRouter(), [ms, setMs] = useState(left);
  useEffect(() => {
    const end = Date.now() + left; let t: ReturnType<typeof setTimeout>;
    const tick = () => {
      const now = end - Date.now(); setMs(Math.max(0, now));
      if (now <= 0) router.refresh();
      t = setTimeout(tick, now <= 0 ? 10_000 : Math.min(now + 50, 10_000));
    };
    tick();
    return () => clearTimeout(t);
  }, [left, router]);
  return <span role="timer">{ms < 60_000 ? 'less than a minute' : formatLeft(ms)}</span>;
}
