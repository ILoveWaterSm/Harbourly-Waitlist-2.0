-- From the review of booking and paying.

-- The hold is over, but the provider says a payment is still going through, so the hour stays taken.
alter table bookings add column payment_finishing boolean not null default false;

create or replace view public_taken_hours as
  select t.coach_id, t.starts_at from taken_hours t join public_coaches c on c.id = t.coach_id
  where not exists (select from bookings b
                    where b.id = t.booking_id and b.status = 'pending_payment' and b.hold_expires_at <= now() and not b.payment_finishing);

-- A coach could read the gamer's fee and total straight from the table. Now nobody can: the gamer's come through the view below.
revoke select on bookings from authenticated;
do $$ begin
  execute (select format('grant select (%s) on bookings to authenticated', string_agg(quote_ident(attname), ', ' order by attnum))
           from pg_attribute where attrelid = 'public.bookings'::regclass and attnum > 0 and not attisdropped
             and attname not in ('platform_fee', 'total', 'payment_finishing'));
end $$;

create or replace view booking_people with (security_barrier) as
  select b.id as booking_id,
         ca.username as coach_username, coalesce(c.display_name, ca.username) as coach_name, ca.avatar_path as coach_avatar,
         ca.country as coach_country, ca.time_zone as coach_zone, coalesce(c.payout_provider, cc.payout_provider) as coach_provider,
         ga.username as gamer_username, ga.avatar_path as gamer_avatar, ga.country as gamer_country, ga.time_zone as gamer_zone,
         -- The gamer's own money; the coach never sees it. One that took money counts before a later one that didn't.
         case when b.gamer_id = auth.uid() then (select p.status from payments p where p.booking_id = b.id
           order by p.status = 'paid' desc, p.status = 'returned' desc, p.created_at desc, p.id limit 1) end as payment,
         case when b.gamer_id = auth.uid() then b.platform_fee end as platform_fee,
         case when b.gamer_id = auth.uid() then b.total end as total
  from bookings b
  join accounts ca on ca.id = b.coach_id join coaches c on c.id = b.coach_id join countries cc on cc.code = ca.country
  join accounts ga on ga.id = b.gamer_id
  where b.gamer_id = auth.uid() or (b.coach_id = auth.uid() and b.status not in ('pending_payment', 'expired'));
