-- Reports, responses and evidence.

-- Reasons are codes; src/lib/reasons.ts has the words. A report always says who made it and whether it's about the session or the payment.
alter table disputes add constraint known_reason check (case about || ' ' || filed_by
  when 'session gamer' then reason in ('coach_no_show', 'ended_early', 'not_coaching', 'coach_behaviour', 'not_as_listed', 'technical', 'other')
  when 'session coach' then reason in ('gamer_no_show', 'gamer_behaviour', 'gamer_left', 'other')
  when 'payment gamer' then reason in ('wrong_amount', 'charged_twice', 'refund_missing', 'other')
  else reason in ('payout_missing', 'payout_wrong', 'other') end);
create index on disputes (booking_id);
create index on disputes (respond_by) where status = 'open';

-- A file can be used once it has been checked and cleaned. Until then `path` is where the browser put it.
alter table uploads add column ready_at timestamptz;
create unique index one_use on dispute_files (upload_id);
create index on uploads (created_at) where kind = 'evidence';
-- Both people can open the files of a report they can both read. Of a payment problem, only the person who made it.
create policy "evidence" on uploads for select to authenticated using (exists (select from dispute_files f where f.upload_id = id));

/**
 * Ends a report about a session and settles the money with it: the only way there is, for the team and for the automatic refund.
 * 'refunded' counts against the coach, and starts their New coach progress again.
 */
create function settle_dispute(which uuid, how text, note text) returns void language plpgsql set search_path = '' as $$
declare d public.disputes; b public.bookings;
begin
  select * into b from public.bookings where id = (select booking_id from public.disputes where id = which) for update;
  select * into d from public.disputes where id = which for update;
  if d.id is null then raise exception 'There is no report %', which; end if;
  if d.status = 'resolved' then raise exception 'This report is already settled: %', d.outcome; end if;
  if d.about <> 'session' then raise exception 'This report is about a payment. Answer it instead'; end if;
  if how = 'split' and d.reason <> 'gamer_no_show' then raise exception 'Only a report that the gamer didn''t show up can end in a split'; end if;

  perform public.settle_booking(b.id, how);
  update public.disputes set status = 'resolved', outcome = how, team_note = note, auto_refund_at = null, resolved_at = now() where id = which;
  insert into public.emails (dedupe_key, account_id, kind, data)
    select 'report_outcome:' || which || ':' || r.role, r.who, 'report_outcome', jsonb_build_object('booking', b.id, 'report', which, 'as', r.role, 'path', r.path || b.id)
    from (values ('gamer', b.gamer_id, '/sessions/'), ('coach', b.coach_id, '/coach/sessions/')) r(role, who, path);
  if how = 'refunded' then
    insert into public.coach_incidents (coach_id, booking_id, kind) values (b.coach_id, b.id, case d.reason when 'coach_no_show' then 'no_show' else 'dispute_upheld' end);
    update public.coaches set new_coach_progress = 0 where id = b.coach_id and new_coach_until is null and new_coach_progress > 0;
    if found then
      insert into public.emails (dedupe_key, account_id, kind, data)
        values ('new_coach_reset:' || b.id || ':coach', b.coach_id, 'new_coach_reset', jsonb_build_object('booking', b.id, 'report', which, 'as', 'coach', 'path', '/coach/sessions/' || b.id)) on conflict do nothing;
    end if;
  end if;
end $$;
