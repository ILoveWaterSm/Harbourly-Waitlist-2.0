import 'server-only';
import { runOut } from './bookings';
import { db, readAs, type Tx } from './db';
import type { Provider } from './services/payments';
import type { BookingStatus } from '@/components/Status';

export type Role = 'gamer' | 'coach';
export const sessionPath = (role: Role, id: string) => `${role === 'coach' ? '/coach' : ''}/sessions/${id}`;
export const PAST_PAGE = 20;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** One booking in a list. `name` is the other person. */
export type Row = { id: string; status: BookingStatus; startsAt: Date; game: string; name: string; avatar: string | null; moving: boolean };

const mine = (tx: Tx, role: Role, who: string) => (role === 'coach' ? tx`b.coach_id = ${who} and b.status not in ('pending_payment', 'expired')` : tx`b.gamer_id = ${who}`);
const AHEAD = ['pending_payment', 'confirmed', 'in_session'];

/** Someone's own hold that has run out is released before they see it, so no page shows a time they've lost as theirs. */
export async function tidyHold(gamerId: string) {
  for (const { id } of await db()<{ id: string }[]>`select id from bookings where gamer_id = ${gamerId} and status = 'pending_payment' and hold_expires_at <= now()`)
    await runOut(id).catch((e: unknown) => console.error('Hold not released', e));
}

/** Everything still ahead, soonest first, and the newest `show` of what's over. */
export function listSessions(who: string, role: Role, show: number) {
  return readAs(who, async (tx) => {
    const rows = (ahead: boolean) => tx<Row[]>`
      select b.id, b.status, b.starts_at as "startsAt", g.name as game, ${role === 'coach' ? tx`p.gamer_username` : tx`p.coach_name`} as name, ${role === 'coach' ? tx`p.gamer_avatar` : tx`p.coach_avatar`} as avatar,
             b.status = 'confirmed' and exists (select from reschedules r where r.booking_id = b.id and r.status = 'open' and r.expires_at > now()) as moving
      from bookings b join games g on g.id = b.game_id join booking_people p on p.booking_id = b.id
      where ${mine(tx, role, who)} and b.status ${ahead ? tx`` : tx`not`} in ${tx(AHEAD)}
      order by b.starts_at ${ahead ? tx`` : tx`desc`}, b.created_at desc, b.id ${ahead ? tx`` : tx`limit ${show}`}`;
    const [count] = await tx<{ past: number }[]>`select count(*)::int as past from bookings b where ${mine(tx, role, who)} and b.status not in ${tx(AHEAD)}`;
    return { ahead: [...await rows(true)], past: [...await rows(false)], total: count!.past };
  });
}

export type Request = { id: string; by: Role; offered: Date[]; status: 'open' | 'accepted' | 'declined' | 'expired' | 'withdrawn'; replyBy: Date; answeredAt: Date | null; kept: boolean };
export type Session = {
  id: string; status: BookingStatus; startsAt: Date; movedFrom: Date | null; holdEnds: Date; createdAt: Date; game: string; gameId: string; rank: string | null;
  currency: string; price: number; rate: number; provider: Provider; cancelledAt: Date | null; cancelledBy: Role | 'harbourly' | null; endedAt: Date | null; releaseAt: Date | null; completedAt: Date | null;
  coachId: string; username: string; name: string; avatar: string | null; country: string; countryName: string; zone: string;
  /** What the coach was paid, once settled. */
  payout: number | null;
  /** When it was sent. Null for the gamer. */
  paidOutAt: Date | null;
  /** The gamer's own money. All null for the coach. */
  fee: number | null; total: number | null; refund: number | null; refundedAt: Date | null; payment: string | null;
  /** The latest request to move it. */
  request: Request | null;
};
/** A booking as one of its two people sees it. Null if it isn't theirs in that role. */
export async function getSession(who: string, role: Role, id: string): Promise<Session | null> {
  if (!UUID.test(id)) return null;
  return readAs(who, async (tx) => {
    const coach = role === 'coach';
    const [b] = await tx<Omit<Session, 'request'>[]>`
      select b.id, b.status, b.starts_at as "startsAt", b.moved_from as "movedFrom", b.hold_expires_at as "holdEnds", b.created_at as "createdAt", g.name as game, b.game_id as "gameId",
             (select l.rank from public_coach_games l where l.coach_id = b.coach_id and l.game_id = b.game_id) as rank,
             b.currency, b.price, b.commission_rate::float8 as rate, p.coach_provider as provider, b.cancelled_at as "cancelledAt", b.cancelled_by as "cancelledBy",
             b.ended_at as "endedAt", b.release_at as "releaseAt", b.completed_at as "completedAt", b.coach_id as "coachId", b.coach_payout as payout,
             ${coach ? tx`p.gamer_username` : tx`p.coach_username`} as username, ${coach ? tx`p.gamer_username` : tx`p.coach_name`} as name, ${coach ? tx`p.gamer_avatar` : tx`p.coach_avatar`} as avatar,
             n.code as country, n.name as "countryName", ${coach ? tx`p.gamer_zone` : tx`p.coach_zone`} as zone,
             p.platform_fee as fee, p.total, p.gamer_refund as refund, p.refunded_at as "refundedAt", p.paid_out_at as "paidOutAt", p.payment
      from bookings b join games g on g.id = b.game_id join booking_people p on p.booking_id = b.id join countries n on n.code = ${coach ? tx`p.gamer_country` : tx`p.coach_country`}
      where b.id = ${id} and ${mine(tx, role, who)}`;
    if (!b) return null;
    const [request] = await tx<Request[]>`
      select id, requested_by as by, offered, case when status = 'open' and expires_at <= now() then 'expired' else status end as status, expires_at as "replyBy", answered_at as "answeredAt", kept_at is not null as kept
      from reschedules where booking_id = ${id} order by created_at desc, id limit 1`;
    return { ...b, request: request ?? null };
  });
}
