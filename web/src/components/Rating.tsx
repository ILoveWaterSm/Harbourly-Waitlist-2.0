import { Icon } from './Icon';
import s from './Rating.module.css';

export function Rating({ value, count }: { value: number | null; count: number }) {
  if (!count || value === null) return <span className={s.none}>No reviews yet</span>;
  return (
    <span className={s.rating}>
      <Icon name="star" size={15} fill /><span className="sr">Rated </span><b>{value.toFixed(1)}</b>
      <span className={s.count}>{count} {count === 1 ? 'review' : 'reviews'}</span>
    </span>
  );
}
export function Stars({ value }: { value: number }) {
  return (
    <span className={s.stars} role="img" aria-label={`${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <span key={n} className={n > value ? s.off : undefined}><Icon name="star" size={15} fill={n <= value} /></span>)}
    </span>
  );
}
