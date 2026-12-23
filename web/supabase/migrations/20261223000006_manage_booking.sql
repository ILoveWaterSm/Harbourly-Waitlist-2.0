-- Managing a booking: cancelling, moving, reminders, and sending what is waiting.

-- After declining a coach's new times, the gamer may cancel for a full refund until they choose to keep the original time.
alter table reschedules add column kept_at timestamptz;

-- Refunds and payouts are taken in turn; one that fails waits a little longer each time.
alter table transfers add column next_try_at timestamptz not null default now();
create index on transfers (next_try_at) where status = 'pending';
-- An email no longer worth sending, such as a reminder for a cancelled session. It has a sent_at too, so it isn't looked at again.
alter table emails add column skipped boolean not null default false;

-- A full refund is the gamer's total, which a coach must not see, so the refund moves to the view as the fee and total did.
revoke select (gamer_refund) on bookings from authenticated;

create or replace view booking_people with (security_barrier) as
  select b.id as booking_id,
         ca.username as coach_username, coalesce(c.display_name, ca.username) as coach_name, ca.avatar_path as coach_avatar,
         ca.country as coach_country, ca.time_zone as coach_zone, coalesce(c.payout_provider, cc.payout_provider) as coach_provider,
         ga.username as gamer_username, ga.avatar_path as gamer_avatar, ga.country as gamer_country, ga.time_zone as gamer_zone,
         -- The gamer's own money; the coach never sees it. One that took money counts before a later one that didn't.
         case when b.gamer_id = auth.uid() then (select p.status from payments p where p.booking_id = b.id
           order by p.status = 'paid' desc, p.status = 'returned' desc, p.created_at desc, p.id limit 1) end as payment,
         case when b.gamer_id = auth.uid() then b.platform_fee end as platform_fee,
         case when b.gamer_id = auth.uid() then b.total end as total,
         case when b.gamer_id = auth.uid() then b.gamer_refund end as gamer_refund,
         -- when the refund of this booking left us; null while it is still waiting to go
         case when b.gamer_id = auth.uid() then (select t.sent_at from transfers t join payments p on p.id = t.payment_id
           where t.booking_id = b.id and t.kind = 'refund' and t.status = 'sent' and p.status = 'paid') end as refunded_at
  from bookings b
  join accounts ca on ca.id = b.coach_id join coaches c on c.id = b.coach_id join countries cc on cc.code = ca.country
  join accounts ga on ga.id = b.gamer_id
  where b.gamer_id = auth.uid() or (b.coach_id = auth.uid() and b.status not in ('pending_payment', 'expired'));
