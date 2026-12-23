import type { ReactNode } from 'react';
import { Card } from '@/components/Card';
import { Shell } from '@/components/Shell';
import s from './account.module.css';

/** One card in the middle of the page. `leave` is for someone logged in who has a step to finish: the top bar only offers a way out. */
export function AccountPage({ leave, children }: { leave?: boolean; children: ReactNode }) {
  return <Shell viewer={null} action leave={leave}><div className={s.page}><Card lit><div className={s.card}>{children}</div></Card></div></Shell>;
}
