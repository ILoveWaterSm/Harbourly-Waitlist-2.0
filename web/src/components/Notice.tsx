import type { ReactNode } from 'react';
import { Icon } from './Icon';
import s from './Notice.module.css';

/** `warn` means someone needs to act or something failed. */
export function Notice({ warn, title, children }: { warn?: boolean; title?: string; children?: ReactNode }) {
  return (
    <div className={warn ? `${s.notice} ${s.warn}` : s.notice} role={warn ? 'alert' : undefined}>
      <Icon name={warn ? 'alert' : 'info'} />
      <div>{title && <p className={s.title}>{title}</p>}{children && <div className={s.text}>{children}</div>}</div>
    </div>
  );
}

/** Nothing here yet, or it failed: what's going on, and the one thing to do. */
export function Blank({ title, children, action, mascot, level = 2 }: { title: string; level?: 1 | 2; children?: ReactNode; action?: ReactNode; mascot?: boolean }) {
  const H = `h${level}` as const;
  return (
    <div className={s.blank}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {mascot && <img src="/mark.png" alt="" width={72} height={72} />}
      <H className={s.blankTitle}>{title}</H>
      {children && <p className={s.text}>{children}</p>}
      {action && <div className={s.action}>{action}</div>}
    </div>
  );
}
export function Skeleton({ w = '100%', h = 14, round }: { w?: number | string; h?: number; round?: boolean }) {
  return <span className={s.skeleton} style={{ width: w, height: h, borderRadius: round ? '50%' : undefined }} />;
}
