import 'server-only';
import { readAs } from './db';
import type { Row } from './sessions';
import { canJoin, LIMITS } from './time';

type Seen = Row & { completedAt: Date | null; currency: string; total: number; holdEnds: Date; releaseAt: Date | null; username: string; gameId: string; reviewed: boolean; offered: Date[] | null; replyBy: Date | null };
export type Todo =
  | { kind: 'join' | 'pay' | 'confirm' | 'move'; by: Date; b: Seen }
  /** Every session still open for a review, in one entry. */
  | { kind: 'review'; by: Date; all: (Row & { by: Date })[] };
export type Problem = { id: string; status: 'open' | 'under_review' | 'resolved'; outcome: string | null; reason: string; sentAt: Date; respondBy: Date | null; responded: boolean; about: 'session' | 'payment'; b: Row };
export type Dashboard = { todo: Todo[]; coming: Row[]; problems: Problem[]; recent: Row[]; brandNew: boolean };

const RECENT = 3;
/** Everything on the gamer dashboard. Each booking is in one place only, the most urgent it fits. */
export async function getDashboard(who: string, now = new Date()): Promise<Dashboard> {
  const { bookings, disputes } = await readAs(who, async (tx) => {
    const cols = tx`b.id, b.status, b.starts_at as "startsAt", g.name as game, b.game_id as "gameId", p.coach_name as name, p.coach_avatar as avatar, p.coach_username as username, b.completed_at as "completedAt",
      b.currency, p.total, b.hold_expires_at as "holdEnds", b.release_at as "releaseAt", exists (select from reviews v where v.booking_id = b.id) as reviewed`;
    const from = tx`from bookings b join games g on g.id = b.game_id join booking_people p on p.booking_id = b.id`;
    const disputes = await tx<(Omit<Problem, 'b'> & { booking: string })[]>`
      select d.id, d.booking_id as booking, d.status, d.outcome, d.reason, d.created_at as "sentAt", d.respond_by as "respondBy", d.responded_at is not null as responded, d.about
      from disputes d join bookings b on b.id = d.booking_id
      where b.gamer_id = ${who} and d.filed_by = 'gamer' and (d.status <> 'resolved' or d.resolved_at > ${new Date(now.getTime() - LIMITS.resolvedStays)}) order by d.status = 'resolved', d.created_at`;
    const shown = disputes.map((d) => d.booking);
    // What can still need something, what is disputed, and enough of the rest to fill Recent whatever the others leave out.
    const bookings = await tx<Seen[]>`
      select ${cols}, m.offered, m.expires_at as "replyBy", mv.id is not null as moving ${from}
      left join reschedules mv on mv.booking_id = b.id and b.status = 'confirmed' and mv.status = 'open' and mv.expires_at > ${now}
      left join reschedules m on m.id = mv.id and m.requested_by = 'coach'
      where b.gamer_id = ${who} and (b.status in ('pending_payment', 'confirmed', 'in_session', 'pending_confirmation') or b.id = any(${shown}::uuid[])
        or (b.status = 'completed' and b.completed_at > ${new Date(now.getTime() - LIMITS.review)}) or b.id in (
          select r.id from bookings r where r.gamer_id = ${who} and r.status in ('completed', 'cancelled', 'refunded', 'split', 'expired') and not r.id = any(${shown}::uuid[])
            and not (r.status = 'completed' and r.completed_at > ${new Date(now.getTime() - LIMITS.review)} and not exists (select from reviews v where v.booking_id = r.id))
          order by r.starts_at desc limit ${RECENT}))
      order by b.starts_at, b.id`;
    return { bookings, disputes };
  });
  const left = new Map(bookings.map((b) => [b.id, b])), take = (test: (b: Seen) => boolean) => [...left.values()].filter((b) => test(b) && left.delete(b.id));

  const problems = disputes.flatMap((d) => { const b = bookings.find((x) => x.id === d.booking); return b ? [{ ...d, b }] : []; });
  // A payment problem doesn't stop anything else, so only its own card speaks for a finished session.
  for (const p of problems) left.delete(p.b.id);
  const reviews = take((b) => b.status === 'completed' && !b.reviewed && !!b.completedAt && b.completedAt.getTime() + LIMITS.review > now.getTime()).map((b) => ({ ...b, by: new Date(b.completedAt!.getTime() + LIMITS.review) })).sort((a, b) => +a.by - +b.by);
  const todo: Todo[] = [
    ...take((b) => ['confirmed', 'in_session'].includes(b.status) && canJoin(now, b.startsAt)).map((b): Todo => ({ kind: 'join', by: new Date(0), b })),
    ...take((b) => b.status === 'pending_payment').map((b): Todo => ({ kind: 'pay', by: b.holdEnds, b })),
    ...take((b) => b.status === 'pending_confirmation').map((b): Todo => ({ kind: 'confirm', by: b.releaseAt ?? now, b })),
    ...take((b) => b.status === 'confirmed' && !!b.offered).map((b): Todo => ({ kind: 'move', by: b.replyBy!, b })),
    ...(reviews.length ? [{ kind: 'review' as const, by: reviews[0]!.by, all: reviews }] : []),
  ].sort((a, b) => +a.by - +b.by);
  const coming = take((b) => ['confirmed', 'in_session'].includes(b.status) && b.startsAt.getTime() > now.getTime());
  const recent = take((b) => ['completed', 'cancelled', 'refunded', 'split', 'expired'].includes(b.status)).reverse().slice(0, RECENT);
  return { todo, coming, problems, recent, brandNew: !bookings.length };
}
