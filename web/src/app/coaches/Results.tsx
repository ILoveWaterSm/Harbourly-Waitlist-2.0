import Link from 'next/link';
import { ButtonLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { LoadMore } from '@/components/LoadMore';
import { Blank, Skeleton } from '@/components/Notice';
import { Avatar, Flag, NewCoach } from '@/components/Person';
import { Price } from '@/components/Price';
import { Rating } from '@/components/Rating';
import { Retry } from '@/components/Retry';
import { browseHref, findCoaches, PAGE, type Filters, type Game } from '@/lib/browse';
import { getCoaches, getHours } from '@/lib/coaches';
import { imageUrl } from '@/lib/images';
import { formatPrice, formatWhole, type Currency } from '@/lib/money';
import { BOOKING_WEEKS, formatWhen, freeTimes, zoneDifference, zoneName } from '@/lib/time';
import { rehearse } from '@/lib/viewer';
import { Bio } from './Bio';
import s from './page.module.css';

type Props = { filters: Filters; games: Game[]; currencies: Map<string, Currency>; mine: Currency; zone: string; viewerId: string | null };

async function load({ filters, currencies, mine, viewerId }: Props) {
  await rehearse();
  const found = findCoaches(await getCoaches(viewerId), filters, currencies, mine);
  const rows = found.matches.slice(0, filters.show);
  return { ...found, rows, hours: await getHours(viewerId, rows.map((r) => r.coach.id)) };
}

export async function Results(props: Props) {
  const { filters, games, currencies, mine, zone } = props;
  const data = await load(props).catch((e: unknown) => { console.error(e); return null; });
  if (!data) return (
    <div className={s.blank} role="alert">
      <Blank mascot title="We couldn’t load coaches" action={<Retry />}>Something went wrong on our side. Your filters are kept, so try again in a moment.</Blank>
    </div>
  );
  const { matches, lowest, rows, hours } = data, total = matches.length, now = new Date();
  const game = games.find((g) => g.id === filters.game)?.name, limit = filters.max && `up to ${formatWhole(filters.max, mine)}`;
  const converted = rows.some((r) => r.coach.currency !== mine.code);
  return (
    <>
      <div className={s.meta}>
        <div role="status"><h2 className={s.count}>
          {total} {total === 1 ? 'coach' : 'coaches'}{(game || limit) && <span> {game && `for ${game}`}{game && limit && ', '}{limit}</span>}
        </h2></div>
        {total > 0 && <p>Prices in {mine.code}.{converted && ' ≈ means converted from the coach’s currency.'}</p>}
      </div>
      {total === 0 ? <div className={s.blank}><Empty {...{ filters, game, limit, currencies, mine }} lowest={lowest} /></div> : (
        <>
          <Card lit flush>
            <ul id="results">
              {rows.map(({ coach: c, listing, others }) => {
                const { weekly, taken } = hours.get(c.id)!, [next] = freeTimes(weekly, c.zone, taken, now, 1);
                return (
                  <li key={c.id} className={s.row}>
                    <div className={s.avatar}><Avatar name={c.name} src={imageUrl(c.avatar)} size={64} /></div>
                    <div className={s.who}>
                      <h3 className={s.name}><Link href={`/coaches/${c.username}`} data-entry>{c.name}</Link>{c.isNew && <NewCoach />}</h3>
                      <p className={s.place}><Flag code={c.country} /><span>{c.countryName}<span className={s.wide}>, {zoneName(c.zone)}, {zoneDifference(c.zone, zone, now)}</span></span></p>
                      {c.languages.length > 0 && <p className={s.muted}>Speaks {c.languages.join(', ')}</p>}
                    </div>
                    {c.bio && <Bio>{c.bio}</Bio>}
                    <div className={s.proof}>
                      <p className={s.muted}>{listing.game}{!filters.game && others > 0 && <span>, +{others} {others === 1 ? 'game' : 'games'}</span>}</p>
                      <p className={s.rank}>{listing.rank}</p>
                      <Rating value={c.rating} count={c.reviews} />
                    </div>
                    <div className={s.decision}>
                      <Price amount={listing.price} currency={currencies.get(c.currency)!} mine={mine} from={!filters.game && others > 0} />
                      <p className={s.next}>{next ? <><span className={s.muted}>Next free</span> <span>{formatWhen(next, zone, now)}</span></> : <span className={s.muted}>No free times in the next {BOOKING_WEEKS} weeks</span>}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
          {total > PAGE && <div className={s.more}><LoadMore list="results" href={browseHref({ ...filters, show: filters.show + PAGE })} shown={rows.length} total={total} label="Load more coaches" busyLabel="Loading more coaches" /></div>}
        </>
      )}
    </>
  );
}

function Empty({ filters, game, limit, lowest, currencies, mine }: {
  filters: Filters; game?: string; limit?: string | 0; lowest: ReturnType<typeof findCoaches>['lowest']; currencies: Map<string, Currency>; mine: Currency;
}) {
  if (lowest) {
    const { text, approx } = formatPrice(lowest.listing.price, currencies.get(lowest.coach.currency)!, mine);
    return (
      <Blank mascot title={`No ${game ? `${game} ` : ''}coaches ${limit}`} action={<ButtonLink look="secondary" scroll={false} href={browseHref({ ...filters, max: undefined, show: 0 })}>Show all prices</ButtonLink>}>
        The lowest {game ? `${game} ` : ''}price right now is {approx && '≈ '}{text} a session. Try a higher max price{game && ' or another game'}.
      </Blank>
    );
  }
  if (game) return (
    <Blank mascot title={`No ${game} coaches yet`} action={<ButtonLink look="secondary" scroll={false} href="/coaches">Show all games</ButtonLink>}>
      New coaches join as their checks finish. Try another game for now.
    </Blank>
  );
  return <Blank mascot title="No coaches yet">New coaches show here as soon as their checks finish.</Blank>;
}

export function ResultsLoading() {
  return (
    <div role="status" aria-label="Loading coaches">
      <div className={s.meta}><Skeleton w={96} /><Skeleton w={260} /></div>
      <Card lit flush>
        {[1, 2, 3, 4, 5, 6].map((n) => (
          <div key={n} className={s.row}>
            <div className={s.avatar}><Skeleton w={64} h={64} round /></div>
            <div className={s.who}><Skeleton w="34%" h={17} /><Skeleton w="62%" /><Skeleton w="46%" /></div>
            <div className={s.bio}><Skeleton w="88%" /></div>
            <div className={s.proof}><Skeleton w="60%" /><Skeleton w="84%" /><Skeleton w="50%" /></div>
            <div className={s.decision}><Skeleton w={110} h={18} /><Skeleton w={130} /></div>
          </div>
        ))}
      </Card>
    </div>
  );
}
