import type { Metadata, Viewport } from 'next';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';
import { getReference } from '@/lib/coaches';
import { imageUrl } from '@/lib/images';
import { getLive, isOn } from '@/lib/live';
import { getSession, sessionPath } from '@/lib/sessions';
import { joinOpensAt } from '@/lib/time';
import { clock, requireViewer } from '@/lib/viewer';
import { Ended } from './Ended';
import { Room } from './Room';

type Props = PageProps<'/sessions/[id]/live'>;
/** One address for both people; which of the two is asking decides what they see. */
const find = cache(async (id: string) => {
  const viewer = await requireViewer(`/sessions/${id}/live`), asGamer = await getSession(viewer.id, 'gamer', id), role = asGamer ? 'gamer' : 'coach';
  return { viewer, role, b: asGamer ?? await getSession(viewer.id, 'coach', id) ?? notFound() } as const;
});
export async function generateMetadata({ params }: Props): Promise<Metadata> { return { title: `Session with ${(await find((await params).id)).b.name}` }; }
/** On Android the page gets shorter when the keyboard opens, so the message box stays in view. */
export const viewport: Viewport = { interactiveWidget: 'resizes-content' };

export default async function LivePage({ params }: Props) {
  const { viewer, role, b } = await find((await params).id), now = await clock(), path = sessionPath(role, b.id);
  if (isOn(b.status) && now < joinOpensAt(b.startsAt)) redirect(path);
  const live = await getLive(viewer.id, b.id, now);
  if (live?.status === 'pending_confirmation') {
    const { currencies } = await getReference(viewer.id), ended = isOn(b.status) ? await getSession(viewer.id, role, b.id) : b;    // it may have ended just now
    return <Ended viewer={viewer} role={role} b={ended!} currency={currencies.get(b.currency)!} />;
  }
  // Cancelled, or closed by a report: the session page says what happened.
  if (!live || !isOn(live.status)) redirect(path);
  return (
    <Room id={b.id} role={role} path={path} game={b.game} zone={viewer.zone} start={b.startsAt.getTime()} first={live}
      me={{ name: viewer.username, avatar: imageUrl(viewer.avatar) }} them={{ name: b.name, avatar: imageUrl(b.avatar) }} />
  );
}
