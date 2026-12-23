import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ButtonLink, TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Blank, Notice, Skeleton } from '@/components/Notice';
import { Retry } from '@/components/Retry';
import { Shell } from '@/components/Shell';
import { getOwnHold } from '@/lib/bookings';
import { getCoaches, getHours, getReference, type Coach } from '@/lib/coaches';
import { readAs } from '@/lib/db';
import { imageUrl } from '@/lib/images';
import { formatPrice, type Currency } from '@/lib/money';
import { BOOKING_WEEKS, formatSession, formatTime, freeTimes, inWords, LIMITS, weeksOf, zoneName } from '@/lib/time';
import { getLocale, getViewer, rehearse, type Viewer } from '@/lib/viewer';
import s from './page.module.css';
import { Picker, type GameChoice } from './Picker';

type Props = PageProps<'/coaches/[username]/book'>;
async function find(params: Props['params']) {
  const viewer = await getViewer(), [coach] = await getCoaches(viewer?.id ?? null, (await params).username.toLowerCase());
  return coach ?? notFound();
}
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `Book a session with ${(await find(params)).name}` };
}

export default async function PickASlot({ params, searchParams }: Props) {
  const coach = await find(params), viewer = await getViewer(), locale = await getLocale(), query = await searchParams;
  if (viewer?.id === coach.id) redirect(`/coaches/${coach.username}`);
  const { currencies } = await getReference(viewer?.id ?? null), currency = currencies.get(coach.currency)!, mine = currencies.get(locale.currency)!;
  const several = coach.games.length > 1, wanted = typeof query.game === 'string' ? query.game : '', at = new Date(typeof query.at === 'string' ? query.at : '');
  return (
    <Shell viewer={viewer} action>
      <p className={s.back}><TextLink quiet href={`/coaches/${coach.username}`}>Back to {coach.name}’s profile</TextLink></p>
      <h1>Book a session with {coach.name}</h1>
      <p className={s.lead}>Choose {several ? 'a game and a' : 'a'} one-hour time. You’ll check everything before you pay.</p>
      <Suspense fallback={<Loading />}>
        <Times {...{ coach, viewer, currency, mine, wanted }} zone={locale.zone} at={Number.isNaN(at.getTime()) ? null : at} back={query.back === '1'} />
      </Suspense>
    </Shell>
  );
}

type TimesProps = { coach: Coach; viewer: Viewer | null; currency: Currency; mine: Currency; zone: string; wanted: string; at: Date | null; back: boolean };
async function load({ coach, viewer }: TimesProps) {
  await rehearse();
  const [hours, held, phone] = await Promise.all([
    getHours(viewer?.id ?? null, [coach.id]),
    viewer && getOwnHold(viewer.id, coach.id),
    viewer && !viewer.phoneVerified ? readAs(viewer.id, (tx) => tx<{ phone: string }[]>`select phone from accounts where id = ${viewer.id}`).then((r) => r[0]?.phone) : null,
  ]);
  return { hours: hours.get(coach.id)!, held, phone };
}

async function Times(props: TimesProps) {
  const { coach, viewer, currency, mine, zone, wanted, at, back } = props;
  const data = await load(props).catch((e: unknown) => { console.error(e); return null; });
  if (!data) return <div role="alert"><Blank mascot title={`We couldn’t load ${coach.name}’s times`} action={<Retry />}>Something went wrong on our side. Try again in a moment.</Blank></div>;
  const now = new Date(), free = freeTimes(data.hours.weekly, coach.zone, data.hours.taken, now);
  const game = coach.games.find((g) => g.gameId === wanted) ?? coach.games[0]!, still = at && free.some((t) => t.getTime() === at.getTime());
  const mineAlready = data.held && at?.getTime() === data.held.startsAt.getTime();
  const games: GameChoice[] = coach.games.map((g) => {
    const shown = formatPrice(g.price, currency, mine);
    return { id: g.gameId, name: g.game, rank: g.rank, price: shown.text, own: shown.approx ? formatPrice(g.price, currency, currency).text : null };
  });
  return (
    <div className={s.page}>
      {data.held && (
        <Notice title={`You’re holding ${formatTime(data.held.startsAt, zone)}`}>
          <p>Pay for it at checkout, or choose another time below and we’ll release this one.</p>
          <p className={s.noticeLink}><TextLink href={`/checkout/${data.held.id}`}>Go to checkout</TextLink></p>
        </Notice>
      )}
      {back && viewer && at && still && <Notice title="You’re logged in, and your choice is still here">{game.game}, {formatTime(at, zone)}. Continue to checkout to hold it.</Notice>}
      {free.length === 0
        ? <Blank mascot title={`${coach.name} has no free times in the next ${BOOKING_WEEKS} weeks`} action={<ButtonLink href="/coaches">Browse other coaches</ButtonLink>}>New times show here as they open up. Check back soon.</Blank>
        : <Picker coach={{ username: coach.username, name: coach.name, avatar: imageUrl(coach.avatar) }} games={games} first={{ game: game.gameId, at: still ? at.toISOString() : '' }}
            weeks={weeksOf(free, zone, now)} zone={zoneName(zone)} names={Object.fromEntries(free.map((t) => [t.toISOString(), formatSession(t, zone)]))}
            next={formatTime(free[0]!, zone)} gone={at && !still && !mineAlready ? { at: at.toISOString(), when: formatTime(at, zone) } : null}
            guest={!viewer} phone={data.phone ? data.phone.slice(-4) : null} holdFor={inWords(LIMITS.hold)} resendWait={LIMITS.codeResend} />}
    </div>
  );
}

function Loading() {
  return (
    <div className={`${s.page} ${s.split}`} role="status" aria-label="Loading times">
      <Card>{Array.from({ length: 7 }, (_, i) => <p key={i} className={s.wait}><Skeleton w={`${90 - (i % 3) * 18}%`} h={22} /></p>)}</Card>
      <Card><p className={s.wait}><Skeleton w="60%" h={22} /></p><p className={s.wait}><Skeleton /></p><p className={s.wait}><Skeleton /></p></Card>
    </div>
  );
}
