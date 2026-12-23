import type { ReactNode } from 'react';
import s from './Card.module.css';

/** The panel from the waitlist site. `lit` strengthens its top line; at most one per view. */
export function Card({ lit, flush, as: Tag = 'div', children }: { lit?: boolean; flush?: boolean; as?: 'div' | 'section' | 'li'; children: ReactNode }) {
  return <Tag className={[s.card, lit && s.lit, flush && s.flush].filter(Boolean).join(' ')}>{children}</Tag>;
}
