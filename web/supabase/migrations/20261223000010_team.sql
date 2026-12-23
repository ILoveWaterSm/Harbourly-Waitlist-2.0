-- What the team runs by hand, in Supabase's SQL editor. docs/TEAM.md says how. Nobody else can reach any of it: not visitors, not members, not the app's API.
create schema team;
revoke all on schema team from public;
alter default privileges in schema team revoke execute on functions from public;

alter table disputes add constraint note_length check (char_length(team_note) between 1 and 500);

/** Every report, the ones that need a decision first. `wait_until` is set while the other person can still respond. */
create view team.reports as
  select d.id as report, d.status, d.outcome, d.about, d.reason, d.filed_by, case when d.status <> 'resolved' and d.responded_at is null and d.respond_by > now() then d.respond_by end as wait_until,
         d.description, d.response, (select count(*) from public.dispute_files f where f.dispute_id = d.id) as files, d.team_note,
         g.username as gamer, c.username as coach, b.game_id as game, b.starts_at, b.ended_at, b.id as booking, b.status as booking_status,
         b.currency, b.price / m.unit as price, b.total / m.unit as gamer_paid, b.gamer_refund / m.unit as refunded, b.coach_payout / m.unit as paid_out, d.created_at, d.responded_at, d.resolved_at
  from public.disputes d join public.bookings b on b.id = d.booking_id join public.accounts g on g.id = b.gamer_id join public.accounts c on c.id = b.coach_id
  join public.currencies k on k.code = b.currency cross join lateral (select power(10::numeric, k.minor_digits) as unit) m
  order by d.status = 'resolved', coalesce(d.responded_at is null and d.respond_by > now(), false), d.created_at;

/** Who was in the call and when, from the call provider's own messages. Being there only before the start doesn't count as coming. */
create view team.attendance as
  select a.booking_id as booking, u.username, case when a.account_id = b.coach_id then 'coach' else 'gamer' end as role, a.joined_at, a.left_at, a.how, b.starts_at
  from public.attendance a join public.bookings b on b.id = a.booking_id join public.accounts u on u.id = a.account_id order by a.booking_id, a.joined_at;

/** The session chat, only of bookings with a report: that is what people were told. */
create view team.chat as
  select m.booking_id as booking, m.created_at as at, u.username, m.body from public.messages m join public.accounts u on u.id = m.sender_id
  where exists (select from public.disputes d where d.booking_id = m.booking_id and d.about = 'session') order by m.booking_id, m.id;

/** Evidence. `path` is where the file is in the "evidence" bucket. */
create view team.evidence as
  select f.dispute_id as report, f.side as sent_by, u.file_name, u.mime, u.path from public.dispute_files f join public.uploads u on u.id = f.upload_id order by f.dispute_id, u.created_at;

/** Refunds and payouts that need a person (`failed`), or that didn't go through at first and are still being tried. */
create view team.stuck_money as
  select t.id as transfer, t.status, t.kind, t.currency, t.amount / power(10::numeric, k.minor_digits) as amount, g.username as gamer, c.username as coach, t.last_error, t.attempts, t.next_try_at,
         p.provider, p.provider_charge as charge, t.provider_ref, t.booking_id as booking, t.created_at
  from public.transfers t join public.bookings b on b.id = t.booking_id join public.accounts g on g.id = b.gamer_id join public.accounts c on c.id = b.coach_id
  join public.payments p on p.id = t.payment_id join public.currencies k on k.code = t.currency
  where t.status = 'failed' or (t.status = 'pending' and t.last_error is not null) order by t.status = 'pending', t.created_at;

/** Settles a report, unless the other person can still respond. Deciding sooner has to be meant, and explained to both. */
create function team.decide(report uuid, how text, note text, early boolean) returns text language plpgsql set search_path = '' as $$
declare d public.disputes; said text := nullif(btrim(note), ''); b public.bookings; digits int;
begin
  -- The booking first, as everywhere, so a response being sent at this moment is either seen here or refused there.
  perform 1 from public.bookings where id = (select booking_id from public.disputes where id = report) for update;
  select * into d from public.disputes where id = report;
  if d.status <> 'resolved' and d.about = 'session' and d.responded_at is null and d.respond_by > now() then
    if not early then raise exception 'They can still respond, until % UTC. To decide now, add: early => true', to_char(d.respond_by at time zone 'UTC', 'DD Mon HH24:MI'); end if;
    if said is null then raise exception 'Deciding before they could respond needs a note, which both of them read'; end if;
  end if;
  perform public.settle_dispute(report, how, said);
  select * into b from public.bookings where id = d.booking_id;
  select minor_digits into digits from public.currencies where code = b.currency;
  return format('Done. Back to the gamer: %s %s. To the coach: %s %s. Both are sent and emailed within a few minutes.',
    b.currency, round(b.gamer_refund / power(10::numeric, digits), digits), b.currency, round(b.coach_payout / power(10::numeric, digits), digits));
end $$;

/** The gamer gets everything back, platform fee included. Counts against the coach. */
create function team.refund(report uuid, note text default null, early boolean default false) returns text language sql set search_path = '' as $$ select team.decide(report, 'refunded', note, early) $$;
/** The coach is paid in full, less commission. */
create function team.release(report uuid, note text default null, early boolean default false) returns text language sql set search_path = '' as $$ select team.decide(report, 'paid', note, early) $$;
/** The gamer didn't show up: half the price each. The platform fee isn't refunded. */
create function team.split(report uuid, note text default null, early boolean default false) returns text language sql set search_path = '' as $$ select team.decide(report, 'split', note, early) $$;

/** Ends a report about a payment, with an answer that only the person who made it reads. Moves no money. */
create function team.answer(report uuid, note text) returns text language plpgsql set search_path = '' as $$
declare d public.disputes; b public.bookings; said text := nullif(btrim(note), '');
begin
  if said is null then raise exception 'An answer needs words: they are emailed to the person who asked'; end if;
  update public.disputes set status = 'resolved', outcome = 'answered', team_note = said, resolved_at = now() where id = report and about = 'payment' and status <> 'resolved' returning * into d;
  if d.id is null then raise exception 'There is no open payment problem %. A report about a session is ended with team.refund, team.release or team.split', report; end if;
  select * into b from public.bookings where id = d.booking_id;
  insert into public.emails (dedupe_key, account_id, kind, data)
    values ('report_outcome:' || d.id || ':' || d.filed_by, case d.filed_by when 'gamer' then b.gamer_id else b.coach_id end, 'report_outcome',
      jsonb_build_object('booking', b.id, 'report', d.id, 'as', d.filed_by, 'path', case d.filed_by when 'gamer' then '/sessions/' else '/coach/sessions/' end || b.id));
  return format('Done. The %s is emailed your answer.', d.filed_by);
end $$;

/** Shows the person that someone is looking at their payment problem. Reports about a session move on by themselves. */
create function team.look_into(report uuid) returns text language plpgsql set search_path = '' as $$
begin
  update public.disputes set status = 'under_review' where id = report and about = 'payment' and status = 'open';
  if not found then raise exception 'There is no payment problem % that is still open', report; end if;
  return 'Done. It now shows as under review.';
end $$;

/** Has the app try a refund or payout again, once its cause is fixed. It never goes out twice: the provider is first asked whether it already did. */
create function team.try_again(transfer uuid) returns text language plpgsql set search_path = '' as $$
begin
  update public.transfers set status = 'pending', attempts = 0, next_try_at = now(), last_error = null where id = transfer and status = 'failed';
  if not found then raise exception 'There is no failed refund or payout %', transfer; end if;
  return 'Done. It is tried again within a minute. If it fails again, it comes back to team.stuck_money.';
end $$;

/** Notes that a failed refund or payout was sent by hand, with the reference of that. Moves no money. */
create function team.sent_by_hand(transfer uuid, ref text) returns text language plpgsql set search_path = '' as $$
declare t public.transfers;
begin
  if nullif(btrim(ref), '') is null then raise exception 'Add the reference of what you sent'; end if;
  update public.transfers set status = 'sent', provider_ref = btrim(ref), sent_at = now(), last_error = null where id = transfer and status = 'failed' returning * into t;
  if t.id is null then raise exception 'There is no failed refund or payout %', transfer; end if;
  if t.kind = 'payout' then
    insert into public.emails (dedupe_key, account_id, kind, data)
      select 'payment_released:' || t.id, b.coach_id, 'payment_released', jsonb_build_object('booking', b.id, 'as', 'coach', 'path', '/coach/sessions/' || b.id) from public.bookings b where b.id = t.booking_id on conflict do nothing;
  end if;
  return 'Done. It now shows as sent.';
end $$;

revoke all on all tables in schema team from public;
revoke all on all functions in schema team from public;
