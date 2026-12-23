import 'server-only';
import { cache } from 'react';
import type { Game, Listing } from './browse';
import { readAs } from './db';
import type { Currency } from './money';
import type { WeeklyHour } from './time';

export type Coach = {
  id: string; username: string; name: string; bio: string | null; avatar: string | null; banner: string | null; languages: string[];
  country: string; countryName: string; zone: string; currency: string; isNew: boolean; reviews: number; rating: number | null;
  games: (Listing & { credentials: string[] })[];
};
export type Review = { id: string; username: string; avatar: string | null; game: string; stars: number; body: string | null; at: Date };
export type Showpiece = { path: string; caption: string | null };

/** Games and currencies: reference rows that every coach page needs. */
export const getReference = cache((viewerId: string | null) => readAs(viewerId, async (tx) => {
  const games = await tx<Game[]>`select id, name from games order by position`;
  const rows = await tx<Currency[]>`
    select code, symbol, minor_digits as "minorDigits", display_step as "displayStep", per_sgd::float8 as "perSgd" from currencies`;
  return { games: [...games], currencies: new Map(rows.map((c) => [c.code, c])) };
}));

/** Live coaches who list at least one game; just one of them when given a username. */
export const getCoaches = cache((viewerId: string | null, username?: string) => readAs(viewerId, (tx) => tx<Coach[]>`
  select c.id, c.username, coalesce(c.display_name, c.username) as name, c.bio, c.avatar_path as avatar, c.banner_path as banner, c.languages,
         c.country, n.name as "countryName", c.time_zone as zone, c.currency, c.is_new as "isNew", c.review_count as reviews, c.rating::float8 as rating, g.games
  from public_coaches c join countries n on n.code = c.country
  join lateral (
    select json_agg(json_build_object('gameId', l.game_id, 'game', e.name, 'rank', l.rank, 'price', l.price, 'credentials', l.credentials) order by l.price, e.position) as games
    from public_coach_games l join games e on e.id = l.game_id where l.coach_id = c.id
  ) g on g.games is not null
  ${username === undefined ? tx`` : tx`where c.username = ${username}`}`));

export type Hours = { weekly: WeeklyHour[]; taken: Date[] };
/** Weekly hours and hours already gone, by coach. */
export async function getHours(viewerId: string | null, coachIds: string[]) {
  const hours = new Map<string, Hours>(coachIds.map((id) => [id, { weekly: [], taken: [] }]));
  if (coachIds.length) await readAs(viewerId, async (tx) => {
    for (const r of await tx`select coach_id, weekday, hour from public_availability where coach_id in ${tx(coachIds)}`)
      hours.get(r.coach_id)!.weekly.push({ weekday: r.weekday, hour: r.hour });
    for (const r of await tx`select coach_id, starts_at from public_taken_hours where coach_id in ${tx(coachIds)} and starts_at > now()`)
      hours.get(r.coach_id)!.taken.push(r.starts_at);
  });
  return hours;
}

export const getProfileExtras = (viewerId: string | null, coachId: string, reviewCount: number) => readAs(viewerId, async (tx) => ({
  showcase: [...await tx<Showpiece[]>`select path, caption from public_showcase where coach_id = ${coachId} order by position`],
  reviews: [...await tx<Review[]>`
    select r.id, r.username, r.avatar_path as avatar, g.name as game, r.stars, r.body, r.created_at as at
    from public_reviews r join games g on g.id = r.game_id where r.coach_id = ${coachId} order by r.created_at desc, r.id limit ${reviewCount}`],
}));
