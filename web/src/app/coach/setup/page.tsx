import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { TextLink } from '@/components/Button';
import { Icon } from '@/components/Icon';
import { Shell } from '@/components/Shell';
import { imageUrl } from '@/lib/images';
import { getSetup, missing } from '@/lib/profile';
import { rangesOf, STEP_NAMES, STEPS, typedPrice, WEEK, type Step } from '@/lib/profile-rules';
import { zoneName } from '@/lib/time';
import { requireViewer } from '@/lib/viewer';
import s from '../coach.module.css';
import { AboutForm, PhotosStep, PricesForm, ShowcaseForm } from './forms';
import { HoursForm } from './HoursForm';

export const metadata: Metadata = { title: 'Set up your profile' };
const LEAD: Record<Step, string> = {
  about: 'This is what gamers read first.',
  photos: 'Both are optional. Without a photo, gamers see the first letter of your name.',
  hours: 'When you can coach in a normal week. Gamers book one-hour sessions inside these hours.',
  prices: 'You set one price per game. Leave a price empty if you don’t want to be booked for that game yet.',
  showcase: 'Optional. Up to 5 images for your profile, like a tournament photo or your notes for students.',
};
/** The profile, one step at a time. Each step is saved as they go on, so they can leave and come back. */
export default async function SetUp({ searchParams }: PageProps<'/coach/setup'>) {
  const viewer = await requireViewer('/coach/setup'), p = await getSetup(viewer.id);
  if (!p) redirect('/coach/apply');
  const asked = (await searchParams).step;
  if (p.status === 'live') redirect(`/coach/profile?part=${STEPS.find((x) => x === asked) ?? 'about'}`);
  if (p.status !== 'approved') redirect('/coach/dashboard');
  const left = missing(p), step = STEPS.find((x) => x === asked) ?? left[0] ?? (p.done ? 'about' : 'showcase');
  const shown = <T extends { path: string }>(x: T) => ({ ...x, path: imageUrl(x.path)! });
  return (
    <Shell viewer={viewer} focus narrow>
      <p className={s.back}><TextLink quiet href="/coach/dashboard">Back to Coach dashboard</TextLink></p>
      <nav aria-label="Profile steps"><ol className={s.track}>{STEPS.map((x) => (
        <li key={x}><Link href={`/coach/setup?step=${x}`} aria-current={x === step ? 'step' : undefined}>{STEP_NAMES[x]}{x !== 'photos' && x !== 'showcase' && !left.includes(x) && <Icon name="check" size={15} />}</Link></li>
      ))}</ol></nav>
      <h1>{STEP_NAMES[step]}</h1>
      <p className={s.lead}>{LEAD[step]}</p>
      {step === 'about' && <AboutForm first={{ name: p.name || p.username, bio: p.bio, languages: p.languages }} />}
      {step === 'photos' && <PhotosStep name={p.name || p.username} avatar={imageUrl(p.avatar)} banner={imageUrl(p.banner)} />}
      {step === 'hours' && <HoursForm zone={zoneName(p.zone)} first={Object.fromEntries(WEEK.map(([, n]) => [n, rangesOf(p.weekly, n)]))} />}
      {step === 'prices' && <PricesForm currency={p.currency} floor={p.floor} games={p.games.map((g) => ({ ...g, price: g.price ? typedPrice(g.price, p.currency) : '' }))} />}
      {step === 'showcase' && <ShowcaseForm pieces={p.showcase.map(shown)} done={p.done} />}
    </Shell>
  );
}
