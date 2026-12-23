-- After the session: where the money goes, and what each side may see of it.

/**
 * The one place a finished session's money is decided: confirmed, released by itself, or settled by the team. Works out the amounts,
 * writes the refund and payout to be sent, and moves the booking. The rates are the ones fixed on the booking.
 * The same sums as src/lib/money.ts, which pages use to show amounts; after.test.ts checks that the two always agree.
 */
create function settle_booking(which uuid, how text) returns void language plpgsql set search_path = '' as $$
declare b public.bookings; paid uuid; refund int; share int; payout int;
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
  -- Asked a day later, unless they've reviewed it by then.
  if how = 'paid' then
    insert into public.emails (dedupe_key, account_id, kind, data, send_after)
      values ('review_due:' || which, b.gamer_id, 'review_due', jsonb_build_object('booking', which, 'as', 'gamer', 'path', '/sessions/' || which), now() + interval '1 day') on conflict do nothing;
  end if;
end $$;

create index on bookings (release_at) where status = 'pending_confirmation';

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
           where t.booking_id = b.id and t.kind = 'refund' and t.status = 'sent' and p.status = 'paid') end as refunded_at,
         -- the same for the coach's payout, which is the coach's to see
         case when b.coach_id = auth.uid() then (select t.sent_at from transfers t
           where t.booking_id = b.id and t.kind = 'payout' and t.status = 'sent') end as paid_out_at
  from bookings b
  join accounts ca on ca.id = b.coach_id join coaches c on c.id = b.coach_id join countries cc on cc.code = ca.country
  join accounts ga on ga.id = b.gamer_id
  where b.gamer_id = auth.uid() or (b.coach_id = auth.uid() and b.status not in ('pending_payment', 'expired'));
