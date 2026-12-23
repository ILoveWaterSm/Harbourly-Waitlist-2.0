'use client';
import { useRouter } from 'next/navigation';
import { useOptimistic, useTransition } from 'react';
import { TextButton } from '@/components/Button';
import { SelectField } from '@/components/Field';
import { browseHref, SORTS, type Filters as Values, type Game, type Sort } from '@/lib/browse';
import s from './page.module.css';

export function Filters({ now, games, prices }: { now: Values; games: Game[]; prices: { value: number; label: string }[] }) {
  const router = useRouter(), [, start] = useTransition(), [picked, pick] = useOptimistic(now);
  const change = (part: Partial<Values>) => {
    const next = { ...picked, ...part, show: 0 };
    start(() => { pick(next); router.push(browseHref(next), { scroll: false }); });
  };
  return (
    <form className={s.filters} role="search" aria-label="Filter coaches" onSubmit={(e) => e.preventDefault()}>
      <SelectField label="Game" name="game" value={picked.game ?? ''} onChange={(e) => change({ game: e.target.value || undefined })}>
        <option value="">All games</option>{games.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
      </SelectField>
      <SelectField label="Max price" name="max" value={picked.max ?? ''} onChange={(e) => change({ max: Number(e.target.value) || undefined })}>
        <option value="">Any price</option>{prices.map((p) => <option key={p.value} value={p.value}>Up to {p.label}</option>)}
      </SelectField>
      <SelectField label="Sort by" name="sort" value={picked.sort} onChange={(e) => change({ sort: e.target.value as Sort })}>
        {Object.entries(SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </SelectField>
      {(picked.game || picked.max) && <div className={s.clear}><TextButton quiet onClick={() => change({ game: undefined, max: undefined })}>Clear filters</TextButton></div>}
    </form>
  );
}
