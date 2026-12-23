-- Holding a time and paying for it.

-- Both rates are fixed when the time is held (DECISIONS.md, "Fees"). The platform fee already is, as an amount.
alter table bookings add column commission_rate numeric(4, 3) not null default 0.12 check (commission_rate between 0 and 1);

-- A payment is written down before the provider is asked for its page, so every message can be matched to one.
alter table payments alter column provider_ref drop not null;
alter table payments add column provider_charge text;    -- what a refund is made against
-- 'returned': paid, but the time had gone or was already paid for. All of it goes back.
alter table payments drop constraint payments_status_check;
alter table payments add constraint payments_status_check check (status in ('open', 'paid', 'failed', 'expired', 'returned'));
create unique index one_open_payment on payments (booking_id) where status = 'open';
create index on payments (booking_id, created_at desc);

-- Refunds and payouts belong to the payment the money came from: at most one of each per payment.
alter table transfers drop constraint transfers_booking_id_kind_key;
alter table transfers add column payment_id uuid not null references payments;
alter table transfers add constraint one_of_each_per_payment unique (payment_id, kind);
create index on transfers (booking_id);

create or replace function check_booking_move() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status is distinct from old.status and not (old.status::text, new.status::text) in (
    ('pending_payment', 'confirmed'), ('pending_payment', 'expired'),
    ('confirmed', 'cancelled'), ('confirmed', 'in_session'), ('confirmed', 'pending_confirmation'), ('confirmed', 'disputed'),
    ('in_session', 'pending_confirmation'), ('in_session', 'disputed'),
    ('pending_confirmation', 'completed'), ('pending_confirmation', 'disputed'),
    ('disputed', 'refunded'), ('disputed', 'completed'), ('disputed', 'split')
  ) then
    raise exception 'A booking cannot move from % to %', old.status, new.status using errcode = 'check_violation';
  end if;
  if (new.coach_id, new.gamer_id, new.game_id, new.currency, new.price, new.platform_fee, new.commission_rate)
     is distinct from (old.coach_id, old.gamer_id, old.game_id, old.currency, old.price, old.platform_fee, old.commission_rate) then
    raise exception 'The people, game and price of a booking are fixed' using errcode = 'check_violation';
  end if;
  return new;
end $$;

-- A hold that has run out no longer counts as taken, even before it has been tidied away.
create or replace view public_taken_hours as
  select t.coach_id, t.starts_at from taken_hours t join public_coaches c on c.id = t.coach_id
  where not exists (select from bookings b where b.id = t.booking_id and b.status = 'pending_payment' and b.hold_expires_at <= now());

-- The two people on a booking, for those two people only. Still there if a profile stops being public.
create view booking_people with (security_barrier) as
  select b.id as booking_id,
         ca.username as coach_username, coalesce(c.display_name, ca.username) as coach_name, ca.avatar_path as coach_avatar,
         ca.country as coach_country, ca.time_zone as coach_zone, coalesce(c.payout_provider, cc.payout_provider) as coach_provider,
         ga.username as gamer_username, ga.avatar_path as gamer_avatar, ga.country as gamer_country, ga.time_zone as gamer_zone,
         -- how the latest payment stands; the coach never sees it
         case when b.gamer_id = auth.uid() then (select p.status from payments p where p.booking_id = b.id order by p.created_at desc, p.id limit 1) end as payment
  from bookings b
  join accounts ca on ca.id = b.coach_id join coaches c on c.id = b.coach_id join countries cc on cc.code = ca.country
  join accounts ga on ga.id = b.gamer_id
  where b.gamer_id = auth.uid() or (b.coach_id = auth.uid() and b.status not in ('pending_payment', 'expired'));
revoke all on booking_people from anon, authenticated;
grant select on booking_people to authenticated;
