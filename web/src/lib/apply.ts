import 'server-only';
import { asSent, hasChanged, LONGEST, problemsIn, readLink, type Answers, type AppliedGame, type Rejection, type Section } from './application';
import { db, readAs, type Tx } from './db';
import { putEmail } from './outbox';
import { detach } from './uploads';

export type CoachStatus = 'draft' | 'submitted' | 'rejected' | 'not_eligible' | 'approved' | 'live' | 'suspended' | 'banned';
export type Application = Answers & {
  status: CoachStatus; submittedAt: Date | null;
  reason: Rejection | null; note: string | null; flagged: Section | 'any' | null; sent: Record<Section, string> | null;
  /** They have to wait until then. Null when they needn't. */
  wait: Date | null;
};
const OPEN = ['draft', 'rejected'];

async function read(tx: Tx, who: string): Promise<Application | null> {
  const [c] = await tx<(Omit<Application, 'games'>)[]>`
    select status, submitted_at as "submittedAt", coalesce(marketplace_url, '') as link, coalesce(motivation, '') as story, rejection_reason as reason, rejection_note as note, rejection_section as flagged, submitted_as as sent,
           case when reapply_after > now() then reapply_after end as wait from coaches where id = ${who}`;
  if (!c) return null;
  const games = await tx<AppliedGame[]>`
    select g.id, g.game_id as "gameId", e.name, coalesce(g.rank, '') as rank,
           coalesce((select json_agg(json_build_object('id', u.id, 'name', u.file_name) order by u.created_at, u.id) from uploads u where u.coach_game_id = g.id and u.kind = 'rank_proof' and u.ready_at is not null), '[]') as proofs
    from coach_games g join games e on e.id = g.game_id where g.coach_id = ${who} order by g.created_at, e.position`;
  return { ...c, games: [...games] };
}
export const getApplication = (who: string) => readAs(who, (tx) => read(tx, who));

/** Whether coaches in someone's country can be paid. Until they can, nobody there can apply. */
export const canCoachFrom = async (who: string) => (await readAs(who, (tx) => tx<{ country: string; open: boolean }[]>`
  select n.name as country, n.payout_provider is not null as open from accounts a join countries n on n.code = a.country where a.id = ${who}`))[0]!;

/** Starts a draft. Pressing twice does nothing more. False if their country isn't open to coaches. */
export async function startApplication(who: string) {
  // Coaches set prices and are paid in their country's currency, whatever they chose to see prices in as a gamer.
  await db()`update accounts a set currency = n.currency from countries n where a.id = ${who} and n.code = a.country and n.payout_provider is not null and a.currency <> n.currency and not exists (select from coaches c where c.id = a.id)`;
  const [row] = await db()`
    insert into coaches (id) select a.id from accounts a join countries n on n.code = a.country where a.id = ${who} and n.payout_provider is not null
    on conflict (id) do update set id = excluded.id returning id`;
  return !!row;
}

/** Does something to a draft or a returned application, and to no other. */
const change = <T>(who: string, work: (tx: Tx) => Promise<T>) => db().begin(async (tx) => {
  const [c] = await tx`select status from coaches where id = ${who} for update`;
  return c && OPEN.includes(c.status) ? { done: await work(tx) } : null;
}) as Promise<{ done: T } | null>;

export const addGame = (who: string, game: string) => change(who, (tx) => tx`insert into coach_games (coach_id, game_id) select ${who}, id from games where id = ${game} on conflict do nothing`);
export const removeGame = (who: string, id: string) => change(who, async (tx) => {
  await detach(tx, who, tx`coach_game_id = ${id}`);
  await tx`delete from coach_games where id = ${id} and coach_id = ${who}`;
});
export const removeProof = (who: string, id: string) => change(who, (tx) => detach(tx, who, tx`id = ${id} and kind = 'rank_proof'`));

export type Typed = { ranks: Record<string, string>; link: string; story: string };
/** Keeps what has been typed so far, finished or not. False if it can't be changed any more. */
export async function saveDraft(who: string, t: Typed) {
  const cut = (s: string, most: number) => [...s].slice(0, most).join('').trim() || null;
  return !!await change(who, async (tx) => {
    await tx`update coaches set marketplace_url = ${cut(t.link, LONGEST.link)}, motivation = ${cut(t.story, LONGEST.story)} where id = ${who}`;
    for (const [id, rank] of Object.entries(t.ranks)) await tx`update coach_games set rank = ${cut(rank, LONGEST.rank)} where id = ${id} and coach_id = ${who}`;
  });
}

/** Sends it to the team. Checked again here, whatever the page let through. */
export async function submitApplication(who: string): Promise<'done' | 'gone' | 'unfinished'> {
  const r = await change(who, async (tx) => {
    const a = (await read(tx, who))!;
    if (a.wait || Object.keys(problemsIn(a)).length || !hasChanged(a, a.sent, a.flagged)) return 'unfinished' as const;
    const link = a.link ? readLink(a.link)! : '';     // the same in both, or it would look changed when it comes back
    const [sent] = await tx`update coaches set status = 'submitted', submitted_at = now(), submitted_as = ${tx.json(asSent({ ...a, link }))}, marketplace_url = ${link || null} where id = ${who} returning rejection_count as before`;
    await tx`update coach_games set status = 'under_review' where coach_id = ${who} and status = 'draft'`;
    await putEmail(tx, `application_sent:${who}:${sent!.before}`, who, 'application_sent', { path: '/coach/dashboard' });
    return 'done' as const;
  });
  return r?.done ?? 'gone';
}
