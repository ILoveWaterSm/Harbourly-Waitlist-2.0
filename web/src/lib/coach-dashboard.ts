import 'server-only';
import { getCoaches, getHours, getProfileExtras, getReference, type Coach, type Review } from './coaches';
import { readAs } from './db';
import { getListings, type Listing } from './listings';
import { payout, type Currency } from './money';
import { reasonName, type About, type Reason } from './reasons';
import type { Role, Row } from './sessions';
import { canJoin, freeTimes, LIMITS } from './time';

type Seen = Row & { offered: Date[] | null; replyBy: Date | null };
export type CoachTodo =
  | { kind: 'join' | 'move'; by: Date; b: Seen }
  /** The gamer reported a problem, and this is the time to say something about it. */
  | { kind: 'respond'; by: Date; reason: string; noShow: boolean; b: Seen };
export type Trouble = { id: string; by: Role; status: 'open' | 'under_review' | 'resolved'; outcome: string | null; reason: string; about: About; sentAt: Date; respondBy: Date | null; responded: boolean; b: Row };
export type CoachDay = {
  todo: CoachTodo[]; coming: Row[]; troubles: Trouble[]; brandNew: boolean; payoutStatus: 'not_started' | 'in_progress' | 'verified' | 'failed'; payoutProvider: 'stripe' | 'xendit';
  currency: Currency; released: number; held: number; heldFor: number; coach: Coach | null; reviews: Review[]; listings: Listing[]; /** Sessions done towards dropping the New coach label. Null once it has. */ progress: number | null; nextFree: Date | null;
};
const REVIEWS = 3;

/** Everything on a live coach's dashboard. Only what a coach may know: their own price and payout, never what the gamer paid or got back. */
export async function getCoachDay(who: string, username: string, now = new Date()): Promise<CoachDay> {
  const [{ bookings, disputes, money, me }, [coach], { reviews }, hours, listings, { currencies }] = await Promise.all([
    readAs(who, async (tx) => {
      const bookings = await tx<Seen[]>`
        select b.id, b.status, b.starts_at as "startsAt", g.name as game, p.gamer_username as name, p.gamer_avatar as avatar, mv.id is not null as moving,
               case when mv.requested_by = 'gamer' then mv.offered end as offered, case when mv.requested_by = 'gamer' then mv.expires_at end as "replyBy"
        from bookings b join games g on g.id = b.game_id join booking_people p on p.booking_id = b.id
        left join reschedules mv on mv.booking_id = b.id and b.status = 'confirmed' and mv.status = 'open' and mv.expires_at > ${now}
        where b.coach_id = ${who} and (b.status in ('confirmed', 'in_session') or exists (select from disputes d where d.booking_id = b.id and (d.status <> 'resolved' or d.resolved_at > ${new Date(now.getTime() - LIMITS.resolvedStays)})))
        order by b.starts_at, b.id`;
      const disputes = await tx<(Omit<Trouble, 'b' | 'reason'> & { reason: Reason; booking: string })[]>`
        select d.id, d.booking_id as booking, d.filed_by as by, d.status, d.outcome, d.reason, d.about, d.created_at as "sentAt", d.respond_by as "respondBy", d.responded_at is not null as responded
        from disputes d join bookings b on b.id = d.booking_id where b.coach_id = ${who} and (d.status <> 'resolved' or d.resolved_at > ${new Date(now.getTime() - LIMITS.resolvedStays)}) order by d.status = 'resolved', d.created_at`;
      // Money still held is worked out as it will be paid: at the price and the rate fixed on each booking.
      const money = await tx<{ status: string; price: number; rate: number; paid: number | null }[]>`
        select status, price, commission_rate::float8 as rate, coach_payout as paid from bookings where coach_id = ${who} and (coach_payout > 0 or status in ('confirmed', 'in_session', 'pending_confirmation', 'disputed'))`;
      const [me] = await tx<{ currency: string; payoutStatus: CoachDay['payoutStatus']; payoutProvider: CoachDay['payoutProvider']; progress: number | null; any: boolean }[]>`
        select a.currency, c.payout_status as "payoutStatus", c.payout_provider as "payoutProvider", case when c.new_coach_until is null then c.new_coach_progress end as progress, exists (select from bookings b where b.coach_id = c.id and b.status not in ('pending_payment', 'expired')) as any from coaches c join accounts a on a.id = c.id where c.id = ${who}`;
      return { bookings: [...bookings], disputes: [...disputes], money: [...money], me: me! };
    }),
    getCoaches(who, username), getProfileExtras(who, who, REVIEWS), getHours(who, [who]), getListings(who), getReference(who),
  ]);
  const left = new Map(bookings.map((b) => [b.id, b])), take = (test: (b: Seen) => boolean) => [...left.values()].filter((b) => test(b) && left.delete(b.id)), of = (id: string) => bookings.find((b) => b.id === id)!;
  const waits = (d: (typeof disputes)[number]) => d.about === 'session' && d.by === 'gamer' && d.status !== 'resolved' && !d.responded && !!d.respondBy && d.respondBy > now;
  const troubles = disputes.filter((d) => !waits(d)).map((d) => ({ ...d, reason: reasonName(d.reason, d.about), b: of(d.booking) }));
  const todo: CoachTodo[] = [
    ...take((b) => ['confirmed', 'in_session'].includes(b.status) && canJoin(now, b.startsAt)).map((b): CoachTodo => ({ kind: 'join', by: new Date(0), b })),
    ...disputes.filter(waits).map((d): CoachTodo => ({ kind: 'respond', by: d.respondBy!, reason: reasonName(d.reason, d.about), noShow: d.reason === 'coach_no_show', b: of(d.booking) })),
    ...take((b) => b.status === 'confirmed' && !!b.offered).map((b): CoachTodo => ({ kind: 'move', by: b.replyBy!, b })),
  ].sort((a, b) => +a.by - +b.by);
  const heldRows = money.filter((m) => m.paid === null), h = hours.get(who)!;
  return {
    todo, troubles, coming: take((b) => ['confirmed', 'in_session'].includes(b.status) && b.startsAt > now), brandNew: !me.any, payoutStatus: me.payoutStatus, payoutProvider: me.payoutProvider, progress: me.progress,
    currency: currencies.get(me.currency)!, released: money.reduce((n, m) => n + (m.paid ?? 0), 0), held: heldRows.reduce((n, m) => n + payout(m.price, m.rate).payout, 0), heldFor: heldRows.length,
    coach: coach ?? null, reviews, listings, nextFree: coach ? freeTimes(h.weekly, coach.zone, h.taken, now, 1)[0] ?? null : null,
  };
}
