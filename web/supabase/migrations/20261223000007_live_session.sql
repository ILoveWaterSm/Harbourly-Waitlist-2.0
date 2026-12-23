-- The live session: who was in the call and when, chat, and which calls are still open at the provider.

-- One row per visit to the call. `visit` is the provider's id for it, so a message that comes twice, or a goodbye that
-- arrives before its hello, ends up in the same row. No-show reports rely on these times, and both people may see them.
alter table attendance add column visit text not null unique;
-- left: pressed Leave. dropped: lost the connection. switched: joined again on another device. closed: the call itself ended.
alter table attendance add column how text check (how in ('left', 'dropped', 'switched', 'closed'));
alter table attendance add check (left_at is null or left_at >= joined_at);
grant select on attendance to authenticated;
create policy "own bookings" on attendance for select to authenticated
  using (exists (select from bookings b where b.id = booking_id));

-- A message sent again after a bad connection carries the same key, and is kept once.
alter table messages add column key uuid not null default gen_random_uuid();
create unique index on messages (booking_id, sender_id, key);

-- Calls people have been let into. The timed job shuts the ones whose session is over. Private: nobody reads this but the server.
create table calls (
  booking_id uuid primary key references bookings on delete cascade,
  opened_at timestamptz not null default now(),
  closed_at timestamptz
);
create index on calls (opened_at) where closed_at is null;
alter table calls enable row level security;
