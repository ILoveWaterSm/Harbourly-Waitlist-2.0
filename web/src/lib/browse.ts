/** Which coaches Browse shows, and in what order. No database here, so the rules can be tested alone. */
import { amountIn, priceSteps, type Currency } from './money';

export const PAGE = 12;
export const SORTS = { price: 'Lowest price', rating: 'Highest rating', reviews: 'Most reviewed' } as const;
export type Sort = keyof typeof SORTS;
export type Game = { id: string; name: string };
export type Filters = { game?: string; max?: number; sort: Sort; show: number };
export type Listing = { gameId: string; game: string; rank: string; price: number };
export type Listed = { username: string; currency: string; rating: number | null; reviews: number; games: Listing[] };

type Params = Record<string, string | string[] | undefined>;
/** Reads the address. Anything it doesn't know is ignored. */
export function readFilters(params: Params, games: Game[], mine: Currency): Filters {
  const one = (key: string) => (typeof params[key] === 'string' ? params[key] : undefined);
  const max = Number(one('max')), sort = one('sort') ?? '', show = Math.ceil(Number(one('show')) / PAGE) * PAGE;
  return {
    game: games.find((g) => g.id === one('game'))?.id,
    max: priceSteps(mine).includes(max) ? max : undefined,
    sort: Object.hasOwn(SORTS, sort) ? (sort as Sort) : 'price',
    show: Number.isFinite(show) && show > PAGE ? show : PAGE,
  };
}
export function browseHref(f: Partial<Filters>) {
  const q = new URLSearchParams();
  if (f.game) q.set('game', f.game);
  if (f.max) q.set('max', String(f.max));
  if (f.sort && f.sort !== 'price') q.set('sort', f.sort);
  if (f.show && f.show > PAGE) q.set('show', String(f.show));
  return q.size ? `/coaches?${q}` : '/coaches';
}

export type Match<T> = { coach: T; listing: Listing; others: number };
/** One entry per coach: the chosen game, or their cheapest. `lowest` is the best price before the price limit. */
export function findCoaches<T extends Listed>(coaches: T[], f: Filters, currencies: Map<string, Currency>, mine: Currency) {
  const cost = (m: Match<T>) => m.listing.price / 10 ** currencies.get(m.coach.currency)!.minorDigits / currencies.get(m.coach.currency)!.perSgd;
  const all: Match<T>[] = [];
  for (const coach of coaches) {
    const listing = [...coach.games].sort((a, b) => a.price - b.price).find((g) => !f.game || g.gameId === f.game);
    if (listing) all.push({ coach, listing, others: coach.games.length - 1 });
  }
  all.sort((a, b) =>
    (f.sort === 'rating' ? (b.coach.rating ?? 0) - (a.coach.rating ?? 0) || b.coach.reviews - a.coach.reviews : 0)
    || (f.sort === 'reviews' ? b.coach.reviews - a.coach.reviews : 0)
    || cost(a) - cost(b) || (a.coach.username < b.coach.username ? -1 : 1));
  const matches = all.filter((m) => f.max === undefined || amountIn(m.listing.price, currencies.get(m.coach.currency)!, mine) <= f.max);
  return { matches, lowest: all.length ? all.reduce((a, b) => (cost(b) < cost(a) ? b : a)) : null };
}
