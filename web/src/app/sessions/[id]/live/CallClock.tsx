import s from './CallClock.module.css';

const two = (n: number) => String(n).padStart(2, '0');
/** 12:34 / 60:00, or when it starts. */
export function CallClock({ now, start, starts, ends }: { now: number; start: number; starts: string; ends: string }) {
  if (now < start) return <div className={s.clock}><span className={s.big}>Starts {starts}</span></div>;
  const sec = Math.min(3600, Math.floor((now - start) / 1000));
  return (
    <div className={s.clock}>
      <span className={s.time} role="timer" aria-label="Time in the session">{two(Math.floor(sec / 60))}:{two(sec % 60)}<small> / 60:00</small></span>
      <span className={s.end}>Ends {ends}</span>
    </div>
  );
}
