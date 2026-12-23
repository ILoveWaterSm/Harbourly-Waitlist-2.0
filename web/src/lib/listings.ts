import 'server-only';
import { LONGEST, type GameRejection, type Proof } from './application';
import { db, readAs, type Tx } from './db';
import { oneLine, priceProblem, readPrice } from './profile-rules';
import { getSetup, type Saved } from './profile';
import { detach } from './uploads';

export type ListingStatus = 'draft' | 'under_review' | 'approved' | 'declined';
/** One of a coach's games as they see it. `pending` is a new rank the team is checking; `rank` is the one gamers see until then. */
export type Listing = { id: string; gameId: string; name: string; status: ListingStatus; rank: string; pending: string | null; price: number | null; sentAt: Date | null; reason: GameRejection | null; note: string | null; proofs: Proof[] };
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

const read = (tx: Tx, who: string, id?: string) => tx<Listing[]>`
  select g.id, g.game_id as "gameId", e.name, g.status, coalesce(g.rank, '') as rank, g.pending_rank as pending, g.price, g.sent_at as "sentAt", g.declined_reason as reason, g.declined_note as note,
         coalesce((select json_agg(json_build_object('id', u.id, 'name', u.file_name) order by u.created_at, u.id) from uploads u where u.coach_game_id = g.id and u.kind = 'rank_proof' and u.ready_at is not null and u.answered_at is null), '[]') as proofs
  from coach_games g join games e on e.id = g.game_id where g.coach_id = ${who} ${id ? tx`and g.id = ${id}` : tx``} order by g.status = 'approved' desc, e.position`;
export const getListings = (who: string) => readAs(who, (tx) => read(tx, who));
export const getListing = async (who: string, id: string) => (UUID.test(id) ? (await readAs(who, (tx) => read(tx, who, id)))[0] ?? null : null);
/** Nothing is with the team, so the rank and its proof can change. */
export const isOpen = (l: Pick<Listing, 'status' | 'pending'>) => l.status !== 'under_review' && !l.pending;

/** Changes a live coach's games, and nobody else's. */
const change = <T>(who: string, work: (tx: Tx) => Promise<T>) => db().begin(async (tx) => ((await tx`select from coaches where id = ${who} and status = 'live' for update`).length ? work(tx) : null)) as Promise<T | null>;

/** Starts a listing for another game, or finds the one there is. Gives back its id. */
export const startListing = (who: string, game: string) => change(who, async (tx) => {
  await tx`insert into coach_games (coach_id, game_id) select ${who}, id from games where id = ${game} on conflict do nothing`;
  return (await tx<{ id: string }[]>`select id from coach_games where coach_id = ${who} and game_id = ${game}`)[0]?.id ?? null;
});
/** Throws away one that isn't on the profile and isn't with the team. */
export const dropListing = (who: string, id: string) => change(who, async (tx) => {
  const [g] = UUID.test(id) ? await tx`select id from coach_games where id = ${id} and coach_id = ${who} and status in ('draft', 'declined') for update` : [];
  if (!g) return;
  await detach(tx, who, tx`coach_game_id = ${id}`); await tx`delete from coach_games where id = ${id}`;
});
export const dropListingProof = (who: string, id: string) => change(who, async (tx) => (UUID.test(id) && (await detach(tx, who, tx`id = ${id} and kind = 'rank_proof' and answered_at is null and coach_game_id in (select g.id from coach_games g where g.coach_id = ${who} and g.status <> 'under_review' and g.pending_rank is null)`)).count > 0) || null);

/** Sends a new game or a new rank to the team. A new game has its price with it, so it can be booked as soon as they say yes. */
export async function sendListing(who: string, id: string, typed: { rank: string; price: string }): Promise<Saved> {
  const p = await getSetup(who), rank = oneLine(typed.rank);
  if (!p || !UUID.test(id)) return 'gone';
  let sent = false;
  const r = await change(who, async (tx): Promise<Saved> => {
    const [l] = await read(tx, who, id), fields: Record<string, string> = {};
    if (!l || !isOpen(l)) return 'gone';
    const update = l.status === 'approved', wrong = update ? null : typed.price.trim() ? priceProblem(typed.price.trim(), p.currency, p.floor) : 'Set your price for a one-hour session.';
    if (!rank) fields.rank = 'Enter your rank or top achievement.';
    else if (rank.length > LONGEST.rank) fields.rank = `Keep it to ${LONGEST.rank} characters.`;
    else if (update && rank === l.rank) fields.rank = 'That’s the rank gamers see now. Enter the new one.';
    if (wrong) fields.price = wrong;
    if (!l.proofs.length) fields.proof = 'Add at least one screenshot that shows this rank.';
    if (Object.keys(fields).length) return { fields };
    if (update) await tx`update coach_games set pending_rank = ${rank}, sent_at = now(), declined_reason = null, declined_note = null where id = ${id}`;
    else await tx`update coach_games set status = 'under_review', rank = ${rank}, price = ${readPrice(typed.price.trim(), p.currency)}, sent_at = now(), declined_reason = null, declined_note = null where id = ${id}`;
    sent = true;
    return null;
  });
  return r ?? (sent ? null : 'gone');
}
