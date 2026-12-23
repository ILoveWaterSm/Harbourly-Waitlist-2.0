-- Xendit can't be asked twice for the same account without risking two. If its answer got lost, a person finds out what happened there and says so here.

/** With an account id: that is this coach's account. Without one: there is none, so they can start again. */
create function team.set_payout_account(coach text, account text default null) returns text language plpgsql set search_path = '' as $$
declare c record; at text := nullif(btrim(account), '');
begin
  select k.id, k.payout_account, n.payout_provider into c from public.coaches k join public.accounts a on a.id = k.id join public.countries n on n.code = a.country
    where a.username = lower(ltrim(btrim(coach), '@')) for update of k;
  if c.id is null then raise exception 'There is no coach called %', coach; end if;
  if c.payout_account is not null then raise exception '% already has a payout account: %', coach, c.payout_account; end if;
  if at is null then
    update public.coaches set payout_started_at = null where id = c.id;
    return format('Done. %s can start setting up payouts again.', coach);
  end if;
  update public.coaches set payout_account = at, payout_provider = c.payout_provider, payout_status = 'in_progress', payout_started_at = now(), payout_checked_at = null where id = c.id;
  return format('Done. %s is looked up at %s within a minute.', at, c.payout_provider);
end $$;
revoke all on all functions in schema team from public;
