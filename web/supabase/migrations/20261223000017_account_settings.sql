-- Changing an email address, and asking for an account to be deleted.

-- The link in "Confirm your new email". The address waits here until its owner opens it.
alter table auth_links drop constraint auth_links_kind_check;
alter table auth_links add constraint auth_links_kind_check check (kind in ('verify', 'reset', 'email'));
alter table auth_links add column email text;
alter table auth_links add constraint new_email check ((kind = 'email') = (email is not null));

-- Where an email goes when that isn't the account's own address: a new one that isn't proven yet, or the old one after a change. Wiped once sent.
alter table emails add column recipient text;

-- For the team ------------------------------------------------------------

/** People who asked for their account to be deleted, the longest waiting first. They can still change their mind by logging in. */
create view team.deletions as
  select a.username as who, u.email, a.deletion_requested_at as asked_at, k.status as coach_status,
    (select count(*) from public.bookings b where a.id in (b.gamer_id, b.coach_id) and b.status not in ('pending_payment', 'expired')) as bookings_on_record
  from public.accounts a join auth.users u on u.id = a.id left join public.coaches k on k.id = a.id where a.deletion_requested_at is not null order by a.deletion_requested_at;
revoke all on team.deletions from public;
