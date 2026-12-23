import 'server-only';
import { runOutAll } from './bookings';
import { db } from './db';
import { sendEmails } from './mailer';
import { expireMoves } from './manage';
import { sendRefunds } from './refunds';
import { TERMS_VERSION } from './terms';
import { LIMITS } from './time';

const ms = (n: number) => db()`${n} * interval '1 millisecond'`;

/** A session whose hour is over waits for the gamer to confirm, whether anyone joined or not. Paying out by itself after 72 hours is Stage 7. */
export async function endSessions() {
  const sql = db();
  await sql`
    with ended as (
      update bookings set status = 'pending_confirmation', ended_at = starts_at + interval '1 hour', release_at = starts_at + interval '1 hour' + ${ms(LIMITS.autoRelease)}
      where id in (select id from bookings where status in ('confirmed', 'in_session') and starts_at <= now() - interval '1 hour' order by starts_at limit 500 for update skip locked)
      returning id, gamer_id)
    insert into emails (dedupe_key, account_id, kind, data)
    select 'session_ended:' || id, gamer_id, 'session_ended', jsonb_build_object('booking', id, 'as', 'gamer', 'path', '/sessions/' || id) from ended on conflict do nothing`;
}

/** Reminders 24 hours and 1 hour before, to both. The start is in the key, so a moved session gets its own. */
export async function writeReminders() {
  const sql = db(), [day, hour] = LIMITS.reminders;
  // Only if it was settled by then: someone who books for this evening has just had the details.
  for (const [kind, before, least] of [['reminder_day', day, 2 * hour], ['reminder_hour', hour, 0]] as const) await sql`
    insert into emails (dedupe_key, account_id, kind, data)
    select ${kind} || ':' || b.id || ':' || extract(epoch from b.starts_at)::bigint || ':' || r.role, r.who, ${kind}, jsonb_build_object('booking', b.id, 'as', r.role, 'path', r.path)
    from bookings b
    left join reschedules m on m.booking_id = b.id and m.status = 'accepted'
    cross join lateral (values ('gamer', b.gamer_id, '/sessions/' || b.id), ('coach', b.coach_id, '/coach/sessions/' || b.id)) r(role, who, path)
    where b.status = 'confirmed' and b.starts_at <= now() + ${ms(before)} and b.starts_at > now() + ${ms(least)}
      and coalesce(m.answered_at, b.confirmed_at) <= b.starts_at - ${ms(before)}
    on conflict do nothing`;
  await sql`
    insert into emails (dedupe_key, account_id, kind, data)
    select 'confirm_soon:' || id, gamer_id, 'confirm_soon', jsonb_build_object('booking', id, 'as', 'gamer', 'path', '/sessions/' || id)
    from bookings where status = 'pending_confirmation' and release_at > now() and release_at <= now() + ${ms(LIMITS.confirmReminder)} on conflict do nothing`;
}

/** Tells everyone once when new terms go live. */
export const tellTerms = () => db()`
  insert into emails (dedupe_key, account_id, kind)
  select 'terms_updated:' || ${TERMS_VERSION} || ':' || id, id, 'terms_updated' from accounts a
  where terms_version <> ${TERMS_VERSION} and suspended_at is null and not exists (select from emails e where e.dedupe_key = 'terms_updated:' || ${TERMS_VERSION} || ':' || a.id) limit 500 on conflict do nothing`;

/** Everything that happens by itself. Called every minute; safe to call twice at once, or late. Gives back the names of the parts that failed. */
export async function runJobs() {
  const failed: string[] = [];
  const run = (jobs: Record<string, () => Promise<unknown>>) => Promise.all(Object.entries(jobs).map(async ([name, job]) => {
    try { await job(); } catch (e) { console.error(`Timed job: ${name} failed`, e); failed.push(name); }
  }));
  await run({ endSessions, writeReminders, expireMoves, tellTerms });
  await run({ runOutAll, sendRefunds, sendEmails: () => sendEmails() });
  return failed;
}
