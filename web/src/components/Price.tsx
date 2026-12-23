import { formatPrice, type Currency } from '@/lib/money';
import s from './Price.module.css';

/** A session price in the viewer's currency. "≈" means converted, "from" that the coach has dearer games too. */
export function Price({ amount, currency, mine, from }: { amount: number; currency: Currency; mine: Currency; from?: boolean }) {
  const { text, approx } = formatPrice(amount, currency, mine);
  return (
    <span className={s.price}>
      {from && <span className={s.side}>from </span>}
      <span className={s.amount}>{approx && <><span className={s.approx} aria-hidden="true">≈ </span><span className="sr">about </span></>}{text}</span>
      <span className={s.side}> a session</span>
    </span>
  );
}
