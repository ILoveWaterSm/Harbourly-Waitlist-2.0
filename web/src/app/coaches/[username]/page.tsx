import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { LoadMore } from '@/components/LoadMore';
import { Blank, Skeleton } from '@/components/Notice';
import { Avatar, Flag, NewCoach } from '@/components/Person';
import { Price } from '@/components/Price';
import { Rating, Stars } from '@/components/Rating';
import { Retry } from '@/components/Retry';
import { Shell } from '@/components/Shell';
import { getCoaches, getHours, getProfileExtras, getReference, type Coach, type Hours, type Review } from '@/lib/coaches';
import { imageUrl } from '@/lib/images';
import { formatPrice, type Currency } from '@/lib/money';
import { BOOKING_WEEKS, DAY, dayKey, formatDay, formatMonth, formatWhen, freeTimes, zoneDifference, zoneName } from '@/lib/time';
import { getLocale, getViewer, rehearse } from '@/lib/viewer';
import { Gallery } from './Gallery';
import s from './page.module.css';

const REVIEWS = 5;
type Props = PageProps<'/coaches/[username]'>;

async function find(params: Props['params']) {
  const viewer = await getViewer(), [coach] = await getCoaches(viewer?.id ?? null, (await params).username.toLowerCase());
  return coach ?? notFound();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const coach = await find(params);
  return { title: coach.name, description: coach.bio ?? undefined };
}

export default async function CoachProfile({ params, searchParams }: Props) {
  const coach = await find(params), viewer = await getViewer(), locale = await getLocale();
  const { currencies } = await getReference(viewer?.id ?? null);
  // The coach can look at it exactly as a gamer would.
  const asks = await searchParams, preview = viewer?.id === coach.id && asks.preview !== undefined, own = viewer?.id === coach.id && !preview, currency = currencies.get(coach.currency)!, mine = currencies.get(locale.currency)!;
  const asked = Math.ceil(Number(asks.reviews) / REVIEWS) * REVIEWS, showing = Number.isFinite(asked) && asked > REVIEWS ? asked : REVIEWS;
  const banner = imageUrl(coach.banner);
  return (
    <Shell viewer={viewer} action={!own}>
      {preview && <div className={s.preview}><p><b>This is a preview.</b> It’s exactly what gamers see, in your currency and time zone.</p><TextLink href="/coach/profile">Back to editing</TextLink></div>}
      <p className={s.back}><TextLink quiet href="/coaches">Back to all coaches</TextLink></p>
      <Card lit flush>
        <div className={s.banner}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {banner && <img src={banner} alt="" />}
        </div>
        <header className={s.head}>
          <div className={s.avatar}><Avatar name={coach.name} src={imageUrl(coach.avatar)} size={96} /></div>
          <div className={s.who}>
            <div className={s.name}><h1>{coach.name}</h1>{coach.isNew && <NewCoach />}</div>
            <p className={s.muted}>@{coach.username}</p>
            <Rating value={coach.rating} count={coach.reviews} />
            <p className={s.place}><Flag code={coach.country} /><span>{coach.countryName}, {zoneName(coach.zone)}, {zoneDifference(coach.zone, locale.zone)}</span></p>
            {coach.languages.length > 0 && <p className={s.muted}>Speaks {coach.languages.join(', ')}</p>}
          </div>
          {own ? (
            <div className={s.own}>
              <p><b>This is your profile</b></p>
              <p className={s.muted}>Gamers see a Book a session button here. You can’t book yourself.</p>
              <p className={s.links}><TextLink href="/coach/profile">Edit profile</TextLink><TextLink href={`/coaches/${coach.username}?preview=1`}>Preview</TextLink></p>
            </div>
          ) : (
            <div className={s.book}>
              <Price amount={coach.games[0]!.price} currency={currency} mine={mine} from={coach.games.length > 1} />
              <ButtonLink href={`/coaches/${coach.username}/book`}>Book a session</ButtonLink>
            </div>
          )}
        </header>
      </Card>
      <Suspense fallback={<BodyLoading />}>
        <Body {...{ coach, own, preview, currency, mine, showing }} zone={locale.zone} viewerId={viewer?.id ?? null} />
      </Suspense>
    </Shell>
  );
}

type BodyProps = { coach: Coach; own: boolean; preview: boolean; currency: Currency; mine: Currency; zone: string; showing: number; viewerId: string | null };

async function load({ coach, showing, viewerId }: BodyProps) {
  await rehearse();
  const [extras, hours] = await Promise.all([getProfileExtras(viewerId, coach.id, showing), getHours(viewerId, [coach.id])]);
  return { ...extras, hours: hours.get(coach.id)! };
}

async function Body(props: BodyProps) {
  const { coach, own, preview, currency, mine, zone, showing } = props;
  const data = await load(props).catch((e: unknown) => { console.error(e); return null; });
  if (!data) return (
    <div className={s.failed} role="alert">
      <Blank mascot title="We couldn’t load the rest of this profile" action={<Retry />}>Something went wrong on our side. Try again in a moment.</Blank>
    </div>
  );
  return (
    <div className={s.body}>
      <div className={s.main}>
        {coach.bio && <section className={s.section}><h2>About</h2><p className={s.bio}>{coach.bio}</p></section>}
        {data.showcase.length > 0 && (
          <section className={s.section}><h2>Showcase</h2><Gallery name={coach.name} images={data.showcase.map((i) => ({ src: imageUrl(i.path)!, caption: i.caption }))} /></section>
        )}
        <section className={s.section}>
          <h2>{coach.games.length > 1 ? 'Games' : 'Game'}</h2>
          <Card flush><ul>{coach.games.map((g) => (
            <li key={g.gameId} className={s.game}>
              <div>
                <h3>{g.game}</h3>
                <p className={s.rank}>{g.rank}</p>
                {g.credentials.length > 0 && <ul className={s.credentials}>{g.credentials.map((c) => <li key={c}>{c}</li>)}</ul>}
              </div>
              <div className={s.cost}>
                <Price amount={g.price} currency={currency} mine={mine} />
                {currency.code !== mine.code && <p className={s.muted}>{coach.name}’s price is {formatPrice(g.price, currency, currency).text}. Your bank converts at checkout.</p>}
                {!own && coach.games.length > 1 && <ButtonLink look="secondary" small href={`/coaches/${coach.username}/book?game=${g.gameId}`} aria-label={`Choose a time for ${g.game}`}>Choose a time</ButtonLink>}
              </div>
            </li>
          ))}</ul></Card>
        </section>
      </div>
      <aside className={s.side}><Availability {...{ coach, own, zone }} hours={data.hours} /></aside>
      <section className={`${s.section} ${s.reviews}`}>
        <div className={s.sectionHead}><h2>Reviews</h2>{coach.reviews > 0 && <Rating value={coach.rating} count={coach.reviews} />}</div>
        {coach.reviews === 0
          ? <p className={s.muted}>No reviews yet. They show here after {coach.name}’s sessions.</p>
          : <>
              <ul id="reviews">{data.reviews.map((r) => <ReviewItem key={r.id} review={r} zone={zone} />)}</ul>
              {coach.reviews > REVIEWS && <LoadMore list="reviews" href={`/coaches/${coach.username}?${preview ? 'preview=1&' : ''}reviews=${showing + REVIEWS}`} shown={data.reviews.length} total={coach.reviews} label="Show more reviews" busyLabel="Loading more reviews" />}
            </>}
      </section>
    </div>
  );
}

function ReviewItem({ review: r, zone }: { review: Review; zone: string }) {
  return (
    <li className={s.review} data-entry tabIndex={-1}>
      <Avatar name={r.username} src={imageUrl(r.avatar)} size={36} />
      <div>
        <p className={s.reviewer}><b>{r.username}</b><Stars value={r.stars} /></p>
        <p className={s.muted}>{r.game}, {formatMonth(r.at, zone)}</p>
        {r.body && <p className={s.words}>{r.body}</p>}
      </div>
    </li>
  );
}

function Availability({ coach, own, zone, hours }: { coach: Coach; own: boolean; zone: string; hours: Hours }) {
  const now = new Date(), free = freeTimes(hours.weekly, coach.zone, hours.taken, now), counts = new Map<string, number>();
  for (const t of free) counts.set(dayKey(t, zone), (counts.get(dayKey(t, zone)) ?? 0) + 1);
  const days = [0, 1, 2, 3, 4, 5, 6].map((n) => new Date(now.getTime() + n * DAY));
  return (
    <Card as="section">
      <h2 className={s.sideTitle}>Availability</h2>
      {free[0] ? <>
        <p className={s.next}>Next free <b>{formatWhen(free[0], zone, now)}</b></p>
        <ul className={s.days}>{days.map((d, i) => {
          const n = counts.get(dayKey(d, zone)) ?? 0;
          return <li key={i} className={n ? undefined : s.none}><span>{i ? formatDay(d, zone) : 'Today'}</span><span>{n ? `${n} ${n === 1 ? 'time' : 'times'}` : 'No times'}</span></li>;
        })}</ul>
        <p className={s.hint}>One-hour times, in your time zone ({zoneName(zone)}).</p>
        {!own && <ButtonLink look="secondary" block href={`/coaches/${coach.username}/book`}>See all times</ButtonLink>}
      </> : <p className={s.next}>No free times in the next {BOOKING_WEEKS} weeks. Check back soon.</p>}
    </Card>
  );
}

function BodyLoading() {
  const lines = (...widths: string[]) => <div className={s.section}><Skeleton w={120} h={22} />{widths.map((w, i) => <Skeleton key={i} w={w} />)}</div>;
  return (
    <div className={s.body} role="status" aria-label="Loading profile">
      <div className={s.main}>{lines('92%', '70%')}{lines('100%', '84%', '60%', '72%')}</div>
      <div className={s.side}><Card>{lines('100%', '100%', '100%', '100%', '100%', '100%', '100%')}</Card></div>
    </div>
  );
}
