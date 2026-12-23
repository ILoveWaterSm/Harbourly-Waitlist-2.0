'use client';
import { useActionState } from 'react';
import { Button } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Notice } from '@/components/Notice';
import s from '../coach.module.css';
import { addGame } from './actions';

/** The games they don't have yet. Choosing one opens its page. */
export function AddGame({ games }: { games: { id: string; name: string }[] }) {
  const [state, go, busy] = useActionState(addGame, {});
  return <form action={go} className={s.end}>{state.error && <Notice warn>{state.error}</Notice>}<div className={s.picks}>{games.map((g) => <Button key={g.id} type="submit" name="game" value={g.id} look="secondary" small disabled={busy}><Icon name="plus" size={16} />{g.name}</Button>)}</div></form>;
}
