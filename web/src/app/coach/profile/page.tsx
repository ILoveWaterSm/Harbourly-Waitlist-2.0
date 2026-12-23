import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Shell } from '@/components/Shell';
import { getReference } from '@/lib/coaches';
import { imageUrl } from '@/lib/images';
import { getListings, type Listing } from '@/lib/listings';
import { getSetup } from '@/lib/profile';
import { rangesOf, STEP_NAMES, STEPS, typedPrice, WEEK, type Step } from '@/lib/profile-rules';
import { formatTime, zoneName } from '@/lib/time';
import { requireViewer } from '@/lib/viewer';
import s from '../coach.module.css';
import { AboutForm, PhotosStep, PricesForm, ShowcaseForm } from '../setup/forms';
import { HoursForm } from '../setup/HoursForm';
import { AddGame } from './AddGame';

export const metadata: Metadata = { title: 'Edit your profile' };
const LEAD: Record<Step, string> = {
  about: 'This is what gamers read first.',
  photos: 'A new photo or banner is checked automatically. The old one stays until the new one has passed.',
  hours: 'When you can coach in a normal week. Gamers book one-hour sessions inside these hours.',
  prices: 'A new price counts for new bookings. Sessions that are already booked keep theirs. Leave a price empty to stop being booked for that game.',
  showcase: 'Up to 5 images for your profile, like a tournament photo or your notes for students. Without any, the section is left out.',
};
/** A live coach's profile, one part at a time. The same forms as when it was set up. */
export default async function EditProfile({ searchParams }: PageProps<'/coach/profile'>) {
  const asked = (await searchParams).part, part = STEPS.find((x) => x === asked) ?? 'about';
  const viewer = await requireViewer(`/coach/profile?part=${part}`), p = await getSetup(viewer.id);
  if (!p) redirect('/coach/apply');
  if (p.status !== 'live') redirect(p.status === 'approved' ? '/coach/setup' : '/coach/dashboard');
  const listings = part === 'prices' ? await getListings(viewer.id) : [], { games } = await getReference(viewer.id);
  const others = listings.filter((l) => l.status !== 'approved'), left = games.filter((g) => !listings.some((l) => l.gameId === g.id));
  return (
    <Shell viewer={viewer} narrow>
      <p className={s.back}><TextLink quiet href="/coach/dashboard">Back to Coach dashboard</TextLink></p>
      <div className={s.top}><h1>Edit your profile</h1><TextLink href={`/coaches/${p.username}?preview=1`}>Preview my public profile</TextLink></div>
      <nav aria-label="Parts of your profile"><ul className={s.track}>{STEPS.map((x) => <li key={x}><Link href={`/coach/profile?part=${x}`} aria-current={x === part ? 'page' : undefined}>{STEP_NAMES[x]}</Link></li>)}</ul></nav>
      <p className={s.lead}>{LEAD[part]}</p>
      {part === 'about' && <AboutForm live first={{ name: p.name, bio: p.bio, languages: p.languages }} />}
      {part === 'photos' && <PhotosStep live name={p.name} avatar={imageUrl(p.avatar)} banner={imageUrl(p.banner)} />}
      {part === 'hours' && <HoursForm live zone={zoneName(p.zone)} first={Object.fromEntries(WEEK.map(([, n]) => [n, rangesOf(p.weekly, n)]))} />}
      {part === 'showcase' && <ShowcaseForm live done pieces={p.showcase.map((x) => ({ ...x, path: imageUrl(x.path)! }))} />}
      {part === 'prices' && <>
        <PricesForm live currency={p.currency} floor={p.floor} games={p.games.map((g) => ({ ...g, price: g.price ? typedPrice(g.price, p.currency) : '', pending: listings.find((l) => l.id === g.id)?.pending }))} />
        <div className={s.more}>
          {others.length > 0 && <section className={s.part}><h2 className={s.title}>Not on your profile yet</h2><Card flush><ul>{others.map((l) => <li key={l.id} className={s.listing}><Waiting l={l} zone={viewer.zone} /></li>)}</ul></Card></section>}
          {left.length > 0 && <section className={s.part}><h2 className={s.title}>Add a game</h2><p className={s.text}>You need a screenshot that proves your rank. The team checks it by hand before the game shows on your profile.</p><AddGame games={left} /></section>}
        </div>
      </>}
    </Shell>
  );
}

function Waiting({ l, zone }: { l: Listing; zone: string }) {
  const [words, label] = l.status === 'under_review' ? [`Under review since ${formatTime(l.sentAt!, zone)}.`, 'View'] : l.status === 'declined' ? ['Not approved. You can send it again.', 'See why'] : ['Not sent to the team yet.', 'Finish'];
  return <><div><h3>{l.name}</h3><p className={l.status === 'declined' ? s.late : undefined}>{words}</p></div><TextLink href={`/coach/profile/games/${l.id}`} aria-label={`${label}: ${l.name}`}>{label}</TextLink></>;
}
