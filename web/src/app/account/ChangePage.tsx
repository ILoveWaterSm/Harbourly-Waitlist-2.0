import type { ReactNode } from 'react';
import { TextLink } from '@/components/Button';
import { Shell } from '@/components/Shell';
import type { Viewer } from '@/lib/viewer';
import s from './account.module.css';

/** One thing to change, on a page of its own. */
export const ChangePage = ({ viewer, title, lead, children }: { viewer: Viewer; title: string; lead?: ReactNode; children: ReactNode }) => (
  <Shell viewer={viewer}><p className={s.back}><TextLink quiet href="/account">Back to Account settings</TextLink></p><h1>{title}</h1>{lead && <p className={s.lead}>{lead}</p>}{children}</Shell>
);
