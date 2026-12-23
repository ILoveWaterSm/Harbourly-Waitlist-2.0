-- From approved to bookable: the payout account, the profile, and going live by itself once everything is done.

-- They've given the provider everything it asked for, so it's the provider's turn.
alter table coaches add column payout_submitted boolean not null default false;
-- When we last began making an account there. Two clicks at once must not make two.
alter table coaches add column payout_started_at timestamptz;
-- How the account stands is as of this moment, so an older answer that arrives late is ignored.
alter table coaches add column payout_checked_at timestamptz;
alter table coaches add column profile_done_at timestamptz;
alter table coaches add constraint payout_has_account check (payout_status = 'not_started' or (payout_account is not null and payout_provider is not null));
create unique index on coaches (payout_provider, payout_account) where payout_account is not null;
create function short_lines(lines text[], most int) returns boolean language sql immutable set search_path = '' as $$ select coalesce(bool_and(char_length(l) between 1 and most), true) from unnest(lines) l $$;
alter table coach_games add constraint credential_length check (short_lines(credentials, 80));

/** The four conditions in USER-FLOW.md, checked together. True only for the call that makes them live, so it can be tried after every step. */
create function go_live(who uuid) returns boolean language plpgsql set search_path = '' as $$
begin
  perform from public.coaches where id = who for update;
  update public.coaches c set status = 'live', went_live_at = now()
    from public.accounts a
    where c.id = who and a.id = who and c.status = 'approved' and c.payout_status = 'verified' and a.phone_verified_at is not null
      and a.suspended_at is null and a.deletion_requested_at is null
      and c.profile_done_at is not null and btrim(coalesce(c.display_name, '')) <> '' and btrim(coalesce(c.bio, '')) <> '' and cardinality(c.languages) > 0
      and exists (select from public.availability v where v.coach_id = who)
      and exists (select from public.coach_games g where g.coach_id = who and g.status = 'approved' and g.price is not null);
  if not found then return false; end if;
  insert into public.emails (dedupe_key, account_id, kind, data)
    select 'coach_live:' || id, id, 'coach_live', jsonb_build_object('path', '/coaches/' || username) from public.accounts where id = who on conflict (dedupe_key) do nothing;
  return true;
end $$;

-- The payout account belongs to a country, and prices are in its currency. Changing either goes through support.
create function check_home() returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.country, new.currency) is distinct from (old.country, old.currency) and (
    exists (select from public.coaches where id = new.id and (payout_account is not null or payout_started_at is not null))
    or exists (select from public.coach_games where coach_id = new.id and price is not null)) then
    raise exception 'The country and currency are fixed once payouts or prices are set' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger home before update of country, currency on accounts for each row execute function check_home();
