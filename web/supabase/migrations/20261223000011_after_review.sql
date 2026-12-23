-- From the review of Stage 7.

-- A payment problem is between one person and Harbourly, so it mustn't stand in the way of the other's, or show that it's there.
drop index one_open_dispute;
create unique index one_open_session_report on disputes (booking_id) where status <> 'resolved' and about = 'session';
create unique index one_open_payment_report on disputes (booking_id, filed_by) where status <> 'resolved' and about = 'payment';

/**
 * A provider remembers a refund or payout by the name we gave it (our id), and gives the same answer for ever. So once it has said no for good
 * (`refused`), trying again needs a new name (`sent_as`). Never otherwise: the old name is what stops it going out twice.
 */
alter table transfers add column refused boolean not null default false, add column sent_as uuid;

-- When what the browser had put up was removed for the last time: its address keeps working for two hours.
alter table uploads add column swept_at timestamptz;
create index on uploads (created_at) where kind = 'evidence' and swept_at is null;

create or replace function team.try_again(transfer uuid) returns text language plpgsql set search_path = '' as $$
begin
  update public.transfers set status = 'pending', attempts = 0, next_try_at = now(), last_error = null, refused = false,
    sent_as = case when refused then gen_random_uuid() else sent_as end, provider_ref = case when refused then null else provider_ref end where id = transfer and status = 'failed';
  if not found then raise exception 'There is no failed refund or payout %', transfer; end if;
  return 'Done. It is tried again within a minute. If it fails again, it comes back to team.stuck_money.';
end $$;
