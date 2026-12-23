import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { TextLink } from '@/components/Button';
import { Card } from '@/components/Card';
import { Notice } from '@/components/Notice';
import { Shell } from '@/components/Shell';
import { Act } from '@/app/sessions/forms';
import { REJECTIONS } from '@/lib/application';
import { getListing, isOpen } from '@/lib/listings';
import { getSetup } from '@/lib/profile';
import { typedPrice } from '@/lib/profile-rules';
import { formatTime } from '@/lib/time';
import { requireViewer } from '@/lib/viewer';
import s from '../../../coach.module.css';
import { drop } from '../../actions';
import { ListingForm } from './ListingForm';

export const metadata: Metadata = { title: 'Your rank' };
/** One of a live coach's games: a new rank for it, or, while it isn't on the profile yet, the whole listing. */
export default async function Game({ params }: PageProps<'/coach/profile/games/[id]'>) {
  const { id } = await params, viewer = await requireViewer(`/coach/profile/games/${id}`), [l, p] = await Promise.all([getListing(viewer.id, id), getSetup(viewer.id)]);
  if (!l || !p) notFound();
  if (p.status !== 'live') redirect('/coach/dashboard');
  const update = l.status === 'approved', asked = l.pending ?? l.rank;
  return (
    <Shell viewer={viewer} narrow>
      <p className={s.back}><TextLink quiet href="/coach/profile?part=prices">Back to your games</TextLink></p>
      <h1>{update ? `Update your ${l.name} rank` : `Add ${l.name}`}</h1>
      {isOpen(l) ? <>
        <p className={s.lead}>{update ? <>Gamers see <b>{l.rank}</b> now, and keep seeing it until the team has checked the new one.</> : 'The team compares your rank with your screenshots. We’ll email you the answer, and the game is on your profile as soon as it’s approved.'}</p>
        {l.reason && <div className={s.gap}><Notice warn title={REJECTIONS[l.reason]}>{l.note && <p>From the team: “{l.note}”</p>}<p>Add new screenshots, then send it again.</p></Notice></div>}
        <ListingForm id={l.id} name={l.name} update={update} rank={update ? '' : l.rank} first={l.proofs} currency={p.currency} floor={p.floor} price={l.price ? typedPrice(l.price, p.currency) : ''} />
        {!update && <div className={s.after}><Act action={drop.bind(null, l.id)} look="secondary" label="Remove this game" busyLabel="Removing…" /></div>}
      </> : <div className={s.state}><Card lit as="section"><div className={s.now}>
        <h2 className={s.title}>The team is checking your rank</h2>
        <div className={s.text}><p>You sent <b>{asked}</b> on {formatTime(l.sentAt!, viewer.zone)}, with {l.proofs.length === 1 ? '1 screenshot' : `${l.proofs.length} screenshots`}. We’ll email you the answer.</p><p>{update ? <>Until then, gamers see <b>{l.rank}</b>.</> : 'Until then, the game isn’t on your profile.'}</p></div>
      </div></Card></div>}
    </Shell>
  );
}
