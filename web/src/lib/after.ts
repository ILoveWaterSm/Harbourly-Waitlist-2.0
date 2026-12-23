import 'server-only';
import { db, readAs, type Tx } from './db';
import { mailSoon, putEmail, soon } from './outbox';
import { sessionPath } from './sessions';
import { LIMITS } from './time';

// After the session: confirming it, paying the coach by itself, and reviews. Problems are in reports.ts.

/** Completes a booking that's locked and waiting to be confirmed. The payout is written with it, and sent afterwards. */
async function complete(tx: Tx, b: { id: string; gamer: string; coach: string }) {
  await tx`select settle_booking(${b.id}, 'paid')`;
  for (const role of ['gamer', 'coach'] as const) await putEmail(tx, `session_confirmed:${b.id}:${role}`, b[role], 'session_confirmed', { booking: b.id, as: role, path: sessionPath(role, b.id) });
}
const payoutsSoon = () => soon(async () => (await import('./transfers')).sendPayouts());

/** The gamer says the session went ahead. False if it isn't theirs, or isn't waiting for that any more. */
export async function confirmSession(who: string, id: string) {
  const done = await db().begin(async (tx) => {
    const [b] = await tx<{ id: string; gamer: string; coach: string }[]>`select id, gamer_id as gamer, coach_id as coach from bookings where id = ${id} and gamer_id = ${who} and status = 'pending_confirmation' for update`;
    if (b) await complete(tx, b);
    return !!b;
  }) as boolean;
  if (done) payoutsSoon();
  return done;
}

/** For the timed job: 72 hours have passed and nobody said otherwise. One at a time and in no order, so one that can't be settled holds up no other. */
export async function autoRelease() {
  const due = await db()<{ id: string }[]>`select id from bookings where status = 'pending_confirmation' and release_at <= now() order by random() limit 200`;
  for (const { id } of due) await db().begin(async (tx) => {
    const [b] = await tx<{ id: string; gamer: string; coach: string }[]>`
      select id, gamer_id as gamer, coach_id as coach from bookings where id = ${id} and status = 'pending_confirmation' and release_at <= now() for update skip locked`;
    if (b) await complete(tx, b);
  }).catch((e: unknown) => console.error(`Session ${id} not released`, e));
  if (due.length) mailSoon();
}

// Reviews ------------------------------------------------------------------

export const LONGEST_REVIEW = 500;
export const reviewUntil = (completed: Date) => new Date(completed.getTime() + LIMITS.review);
export type OwnReview = { stars: number; body: string | null; at: Date };
/** The review of a booking, for either of its two people. */
export const getReview = (who: string, id: string) => readAs(who, async (tx) =>
  (await tx<OwnReview[]>`select stars, body, created_at as at from reviews where booking_id = ${id}`)[0] ?? null);

/** Posts the gamer's one review. False if there is one already, or it's too late. */
export const postReview = (who: string, id: string, stars: number, body: string | null) => db().begin(async (tx) => {
  const [b] = await tx<{ coach: string; game: string; completed: Date; now: Date }[]>`
    select coach_id as coach, game_id as game, completed_at as completed, clock_timestamp() as now from bookings where id = ${id} and gamer_id = ${who} and status = 'completed' for update`;
  if (!b || b.now >= reviewUntil(b.completed)) return false;
  return (await tx`insert into reviews (booking_id, coach_id, gamer_id, game_id, stars, body) values (${id}, ${b.coach}, ${who}, ${b.game}, ${stars}, ${body}) on conflict do nothing returning 1`).length > 0;
}) as Promise<boolean>;
