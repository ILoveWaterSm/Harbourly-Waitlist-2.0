-- The New Coach label drops by itself, and the team sees who keeps letting people down. Nothing here suspends anyone automatically.

/** As before, and a session that is paid in full counts towards dropping the New Coach label. After five the label goes, for good. */
create or replace function settle_booking(which uuid, how text) returns void language plpgsql set search_path = '' as $$
declare b public.bookings; paid uuid; refund int; share int; payout int; done int;
begin
  select * into b from public.bookings where id = which for update;
  if b.id is null then raise exception 'There is no booking %', which; end if;
  if b.status not in ('pending_confirmation', 'disputed') then raise exception 'This booking is %, so its money cannot be settled', b.status using errcode = 'check_violation'; end if;
  select id into paid from public.payments where booking_id = which and status = 'paid';
  if paid is null then raise exception 'Booking % has no payment to settle', which; end if;

  case how
    when 'paid' then refund := 0; share := b.price;
    when 'refunded' then refund := b.price + b.platform_fee; share := 0;
    when 'split' then refund := b.price / 2; share := b.price - refund;       -- the odd cent goes to the coach's half
    else raise exception 'Unknown settlement: %', how;
  end case;
  payout := share - round(share * b.commission_rate)::int;

  update public.bookings set status = (case how when 'paid' then 'completed' else how end)::public.booking_status,
    completed_at = case how when 'paid' then now() end, gamer_refund = refund, coach_payout = payout where id = which;
  insert into public.transfers (booking_id, payment_id, kind, amount, currency)
    select which, paid, kind, amount, b.currency from (values ('refund', refund), ('payout', payout)) t(kind, amount) where amount > 0;
  if how = 'paid' then
    -- Asked a day later, unless they've reviewed it by then.
    insert into public.emails (dedupe_key, account_id, kind, data, send_after)
      values ('review_due:' || which, b.gamer_id, 'review_due', jsonb_build_object('booking', which, 'as', 'gamer', 'path', '/sessions/' || which), now() + interval '1 day') on conflict do nothing;
    update public.coaches set new_coach_progress = least(new_coach_progress + 1, 5), new_coach_until = case when new_coach_progress + 1 >= 5 then now() end
      where id = b.coach_id and new_coach_until is null returning new_coach_progress into done;
    if done = 5 then
      insert into public.emails (dedupe_key, account_id, kind, data)
        select 'new_coach_dropped:' || id, id, 'new_coach_dropped', jsonb_build_object('path', '/coaches/' || username) from public.accounts where id = b.coach_id on conflict do nothing;
    end if;
  end if;
end $$;

-- A session the team called off, which counts against nobody.
alter table bookings drop constraint bookings_cancelled_by_check;
alter table bookings add constraint bookings_cancelled_by_check check (cancelled_by in ('gamer', 'coach', 'harbourly'));

-- For the team ------------------------------------------------------------

/** What the team decided about someone, and when. A flag stays down until something new happens after it. */
create table team.decisions (
  id bigint generated always as identity primary key,
  account_id uuid not null references public.accounts on delete cascade,
  side text not null check (side in ('coach', 'gamer')),
  kind text not null check (kind in ('warned', 'nothing_needed', 'suspended', 'closed', 'lifted')),
  reason text,
  created_at timestamptz not null default now()
);
create index on team.decisions (account_id, side, created_at);

/** Everything that counts: a coach's no-shows, late cancellations and other cancellations, and a gamer's. Not shown to anyone else. */
create view team.incidents as
  select a.username as who, i.*  from (
    select coach_id as account_id, 'coach' as side, kind, booking_id as booking, created_at as happened_at from public.coach_incidents
    union all select gamer_id, 'gamer', 'cancelled_late', id, cancelled_at from public.bookings where status = 'cancelled' and cancelled_by = 'gamer' and coach_payout > 0
    union all select b.gamer_id, 'gamer', 'no_show', b.id, d.resolved_at from public.disputes d join public.bookings b on b.id = d.booking_id where d.reason = 'gamer_no_show' and d.outcome = 'split') i
  join public.accounts a on a.id = i.account_id;

/**
 * People to decide about, the latest first: two or more no-shows or late cancellations, or a coach with three cancellations of any
 * kind in 30 days, with something new since the last decision.
 */
create view team.flags as
  with counted as (
    select account_id, who, side, count(*) filter (where kind = 'no_show') as no_shows, count(*) filter (where kind = 'cancelled_late') as cancelled_late,
      count(*) filter (where side = 'coach' and kind in ('cancelled', 'cancelled_late') and happened_at > now() - interval '30 days') as cancelled_in_30_days,
      count(*) filter (where kind = 'dispute_upheld') as other_reports_upheld,
      max(happened_at) filter (where kind in ('no_show', 'cancelled_late')) as last_serious, max(happened_at) filter (where kind in ('cancelled', 'cancelled_late')) as last_cancelled
    from team.incidents group by account_id, who, side)
  select c.who, c.side, case when serious.flag then 'keeps not showing up or cancelling late' else 'three or more cancellations in 30 days' end as why,
    c.no_shows, c.cancelled_late, c.cancelled_in_30_days, c.other_reports_upheld, d.warnings, d.last_warned, greatest(c.last_serious, c.last_cancelled) as latest
  from counted c join public.accounts a on a.id = c.account_id left join public.coaches k on k.id = c.account_id and c.side = 'coach'
  cross join lateral (select count(*) filter (where kind = 'warned') as warnings, max(created_at) filter (where kind = 'warned') as last_warned, coalesce(max(created_at), '-infinity') as decided from team.decisions where account_id = c.account_id and side = c.side) d
  cross join lateral (select c.no_shows + c.cancelled_late >= 2 and c.last_serious > d.decided as flag) serious
  where (serious.flag or c.cancelled_in_30_days >= 3 and c.last_cancelled > d.decided) and a.suspended_at is null and (c.side = 'gamer' or k.status = 'live') order by latest desc;

create function team.person(who text) returns uuid language plpgsql stable set search_path = '' as $$
declare found_id uuid;
begin
  select id into found_id from public.accounts where username = lower(ltrim(btrim(who), '@'));
  if found_id is null then raise exception 'There is nobody called %', who; end if;
  return found_id;
end $$;

/** Notes a decision and emails it with the reason, which they read. */
create function team.tell(person uuid, side text, kind text, email text, reason text, path text default null) returns void language plpgsql set search_path = '' as $$
declare said text := nullif(btrim(reason), ''); decision bigint;
begin
  if said is null and kind in ('warned', 'suspended', 'closed') then raise exception 'This needs a reason, which they read'; end if;
  insert into team.decisions (account_id, side, kind, reason) values (person, side, kind, said) returning id into decision;
  insert into public.emails (dedupe_key, account_id, kind, data) values (email || ':' || decision, person, email, jsonb_strip_nulls(jsonb_build_object('as', side, 'note', said, 'path', path)));
end $$;

/** Emails a warning. `side` is what it's about: them as a 'coach' or as a 'gamer'. */
create function team.warn(who text, side text, reason text) returns text language plpgsql set search_path = '' as $$
declare person uuid := team.person(who);
begin
  if side = 'coach' and not exists (select from public.coaches where id = person and status = 'live') then raise exception '% is not a live coach', who; end if;
  perform team.tell(person, side, 'warned', 'reliability_warning', reason, case side when 'coach' then '/coach/sessions' else '/sessions' end);
  return format('Done. %s is emailed the warning.', who);
end $$;

/** Takes the flag down without telling them. It comes back if something new happens. */
create function team.nothing_needed(who text, side text) returns text language plpgsql set search_path = '' as $$
begin
  insert into team.decisions (account_id, side, kind) values (team.person(who), side, 'nothing_needed');
  return format('Done. %s is off the list until something new happens.', who);
end $$;

/**
 * Calls off every session that hasn't started yet: as a 'coach', as a 'gamer', or both when left out. Each gamer is refunded in full, both people
 * are emailed, and it counts against nobody. Times that are held but not paid for are let go; a payment that still arrives is sent back.
 */
create function team.call_off(who text, side text default null) returns text language plpgsql set search_path = '' as $$
declare person uuid := team.person(who); b public.bookings; paid uuid; n int := 0;
begin
  if side not in ('coach', 'gamer') then raise exception 'Use ''coach'' or ''gamer'', or leave it out for both'; end if;
  for b in select * from public.bookings where status in ('confirmed', 'pending_payment') and starts_at > now() and (coach_id = person and side is distinct from 'gamer' or gamer_id = person and side is distinct from 'coach') order by id for update loop
    if b.status = 'pending_payment' then
      update public.payments set status = 'expired' where booking_id = b.id and status = 'open';
      update public.bookings set status = 'expired', payment_finishing = false where id = b.id;
      continue;
    end if;
    select id into paid from public.payments where booking_id = b.id and status = 'paid';
    if paid is null then raise exception 'Booking % is confirmed but has no payment', b.id; end if;
    update public.reschedules set status = 'withdrawn', answered_at = now() where booking_id = b.id and status = 'open';
    delete from public.taken_hours where booking_id = b.id and reason = 'offer';
    update public.bookings set status = 'cancelled', cancelled_at = now(), cancelled_by = 'harbourly', gamer_refund = b.price + b.platform_fee, coach_payout = 0 where id = b.id;
    insert into public.transfers (booking_id, payment_id, kind, amount, currency) values (b.id, paid, 'refund', b.price + b.platform_fee, b.currency);
    insert into public.emails (dedupe_key, account_id, kind, data)
      select 'booking_cancelled:' || b.id || ':' || r.role, r.id, 'booking_cancelled', jsonb_build_object('booking', b.id, 'as', r.role, 'path', r.path || b.id)
      from (values ('gamer', b.gamer_id, '/sessions/'), ('coach', b.coach_id, '/coach/sessions/')) r(role, id, path);
    n := n + 1;
  end loop;
  return format('%s called off and refunded in full.', case n when 1 then '1 session is' else n || ' sessions are' end);
end $$;

/** Takes a coach off the site. They can still log in, and book as a gamer. Sessions already booked go ahead unless you call them off. */
create function team.suspend_coach(coach text, reason text) returns text language plpgsql set search_path = '' as $$
declare person uuid := team.person(coach); ahead int;
begin
  update public.coaches set status = 'suspended' where id = person and status = 'live';
  if not found then raise exception '% is not a live coach', coach; end if;
  perform team.tell(person, 'coach', 'suspended', 'coach_suspended', reason, '/coach/sessions');
  select count(*) into ahead from public.bookings where coach_id = person and status = 'confirmed' and starts_at > now();
  return format('Done. %s is off the site and emailed the reason.', coach) || case when ahead > 0 then format(' Sessions still to come: %s. They go ahead, unless you run: select team.call_off(''%s'', ''coach'');', ahead, coach) else '' end;
end $$;

/** Puts a suspended coach back on the site. */
create function team.lift_coach(coach text) returns text language plpgsql set search_path = '' as $$
declare person uuid := team.person(coach);
begin
  update public.coaches set status = 'live' where id = person and status = 'suspended';
  if not found then raise exception '% is not a suspended coach', coach; end if;
  perform team.tell(person, 'coach', 'lifted', 'coach_restored', null, '/coach/dashboard');
  return format('Done. Gamers can book %s again.', coach);
end $$;

/** Shuts someone out of the whole site, as a gamer and as a coach, and calls off everything they had coming up. `for_good` can't be undone. */
create function team.suspend_account(who text, reason text, for_good boolean default false) returns text language plpgsql set search_path = '' as $$
declare person uuid := team.person(who); off text := team.call_off(who); is_coach boolean;
begin
  update public.accounts set suspended_at = coalesce(suspended_at, now()), suspended_reason = btrim(reason) where id = person and (suspended_at is null or for_good and not exists (select from team.decisions where account_id = person and kind = 'closed'));
  if not found then raise exception '% is already suspended', who; end if;
  select exists (select from public.coaches where id = person) into is_coach;
  if for_good then update public.coaches set status = 'banned' where id = person; end if;
  perform team.tell(person, case when is_coach then 'coach' else 'gamer' end, case when for_good then 'closed' else 'suspended' end, case when for_good then 'account_closed' else 'account_suspended' end, reason);
  return format('Done. %s is shut out and emailed the reason. ', who) || off;
end $$;

/** Lets someone back in. */
create function team.lift_account(who text) returns text language plpgsql set search_path = '' as $$
declare person uuid := team.person(who);
begin
  if exists (select from team.decisions where account_id = person and kind = 'closed') then raise exception '% was shut out for good', who; end if;
  update public.accounts set suspended_at = null, suspended_reason = null where id = person and suspended_at is not null;
  if not found then raise exception '% is not suspended', who; end if;
  perform team.tell(person, case when exists (select from public.coaches where id = person) then 'coach' else 'gamer' end, 'lifted', 'account_restored', null, '/dashboard');
  return format('Done. %s can use Harbourly again.', who);
end $$;

revoke all on all tables in schema team from public;
revoke all on all functions in schema team from public;
