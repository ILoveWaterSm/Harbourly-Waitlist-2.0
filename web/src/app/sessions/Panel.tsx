import type { ReactNode } from 'react';
import { Card } from '@/components/Card';
import type { Currency } from '@/lib/money';
import type { Report } from '@/lib/reports';
import type { Role, Session } from '@/lib/sessions';
import type { Viewer } from '@/lib/viewer';
import s from './sessions.module.css';

/** What every part of the session page is given. */
export type Seen = { b: Session; viewer: Viewer; role: Role; currency: Currency; now: Date; path: string; reports: Report[] };
/** What the session needs now. */
export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return <Card lit as="section"><h2 className={s.title}>{title}</h2><div className={s.text}>{children}</div></Card>;
}
