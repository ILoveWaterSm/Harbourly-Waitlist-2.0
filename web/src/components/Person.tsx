import s from './Person.module.css';

export function Avatar({ name, src, size = 40 }: { name: string; src?: string | null; size?: number }) {
  return (
    <span className={s.avatar} style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" /> : name.charAt(0).toUpperCase()}
    </span>
  );
}
export function Flag({ code }: { code: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img className={s.flag} src={`/flags/${code.toLowerCase()}.svg`} alt="" width={21} height={14} />;
}
export function NewCoach() {
  return <span className={s.newCoach}>New coach</span>;
}
