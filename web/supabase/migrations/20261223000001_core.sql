-- Harbourly core schema.
-- Rules: design/DECISIONS.md and design/USER-FLOW.md. Money is stored in minor units (cents, sen, centavos).
-- Clients never write to these tables. The server writes, and row-level security limits what each person reads.

-- Reference data ----------------------------------------------------------

create table currencies (
  code text primary key check (code ~ '^[A-Z]{3}$'),
  symbol text not null,
  minor_digits smallint not null,
  display_step int not null default 1,      -- converted prices round to this many whole units
  per_sgd numeric not null check (per_sgd > 0),
  price_floor int,                          -- minor units; only currencies coaches charge in
  rate_updated_at timestamptz not null default now()
);

create table countries (
  code text primary key check (code ~ '^[A-Z]{2}$'),
  name text not null,
  dial_code text not null,
  currency text not null references currencies,
  time_zone text not null,
  payout_provider text check (payout_provider in ('stripe', 'xendit'))  -- null: gamers only
);

create table games (
  id text primary key,
  name text not null,
  position smallint not null unique
);

-- People ------------------------------------------------------------------

create table accounts (
  id uuid primary key references auth.users on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9][a-z0-9._]{1,18}[a-z0-9]$'),
  first_name text not null,
  last_name text not null,
  date_of_birth date not null,
  phone text not null,
  phone_verified_at timestamptz,
  country text not null references countries,
  time_zone text not null,
  currency text not null references currencies,
  avatar_path text,
  terms_version text not null,
  terms_accepted_at timestamptz not null,
  suspended_at timestamptz,
  suspended_reason text,
  deletion_requested_at timestamptz,
  created_at timestamptz not null default now()
);

create type coach_status as enum
  ('draft', 'submitted', 'rejected', 'not_eligible', 'approved', 'live', 'suspended', 'banned');
create type payout_status as enum ('not_started', 'in_progress', 'verified', 'failed');

create table coaches (
  id uuid primary key references accounts on delete cascade,
  status coach_status not null default 'draft',
  display_name text check (char_length(display_name) between 1 and 30),
  bio text check (char_length(bio) <= 500),
  banner_path text,
  languages text[] not null default '{}',
  marketplace_url text,
  motivation text,
  -- review of the application
  submitted_at timestamptz,
  rejection_count smallint not null default 0,
  rejection_section text,
  rejection_reason text,
  rejection_note text,
  reapply_after timestamptz,
  -- payout
  payout_provider text check (payout_provider in ('stripe', 'xendit')),
  payout_account text,
  payout_status payout_status not null default 'not_started',
  -- live
  went_live_at timestamptz,
  new_coach_progress smallint not null default 0 check (new_coach_progress between 0 and 5),
  new_coach_until timestamptz,              -- when the New Coach label dropped; null while it shows
  created_at timestamptz not null default now()
);

create type listing_status as enum ('draft', 'under_review', 'approved', 'declined');

create table coach_games (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references coaches on delete cascade,
  game_id text not null references games,
  status listing_status not null default 'draft',
  rank text not null check (char_length(rank) between 1 and 40),
  pending_rank text check (char_length(pending_rank) between 1 and 40),
  price int check (price > 0),
  credentials text[] not null default '{}' check (cardinality(credentials) <= 3),
  created_at timestamptz not null default now(),
  unique (coach_id, game_id)
);

create table availability (                 -- weekly hours, in the coach's own time zone
  coach_id uuid not null references coaches on delete cascade,
  weekday smallint not null check (weekday between 0 and 6),   -- 0 is Sunday
  hour smallint not null check (hour between 0 and 23),
  primary key (coach_id, weekday, hour)
);

create table uploads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references accounts on delete cascade,
  kind text not null check (kind in ('avatar', 'banner', 'showcase', 'rank_proof', 'evidence')),
  path text not null unique,
  mime text not null,
  bytes int not null check (bytes > 0),
  file_name text not null,
  -- public images are checked automatically; private ones are read by the team
  check_status text not null default 'checking' check (check_status in ('checking', 'passed', 'refused', 'private')),
  coach_game_id uuid references coach_games on delete cascade,  -- rank proof
  created_at timestamptz not null default now()
);

create table showcase (
  coach_id uuid not null references coaches on delete cascade,
  position smallint not null check (position between 1 and 5),
  upload_id uuid not null references uploads on delete cascade,
  caption text check (char_length(caption) <= 80),
  primary key (coach_id, position) deferrable initially immediate
);

-- Bookings ----------------------------------------------------------------

create type booking_status as enum
  ('pending_payment', 'expired', 'confirmed', 'cancelled', 'in_session', 'pending_confirmation',
   'completed', 'disputed', 'refunded', 'split');

create table bookings (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null references coaches,
  gamer_id uuid not null references accounts,
  game_id text not null references games,
  starts_at timestamptz not null check (date_trunc('hour', starts_at) = starts_at),
  status booking_status not null default 'pending_payment',
  -- fixed when the time is held; later price or fee changes never touch a booking
  currency text not null references currencies,
  price int not null check (price > 0),
  platform_fee int not null check (platform_fee >= 0),
  total int generated always as (price + platform_fee) stored,
  hold_expires_at timestamptz not null,
  confirmed_at timestamptz,
  moved_from timestamptz,
  end_requested_by uuid references accounts,
  ended_at timestamptz,
  release_at timestamptz,                   -- 72 hours after it ended; null while a problem is open
  completed_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by text check (cancelled_by in ('gamer', 'coach')),
  -- how the money ended up; set once, with the final status
  gamer_refund int check (gamer_refund >= 0),
  coach_payout int check (coach_payout >= 0),
  created_at timestamptz not null default now(),
  check (coach_id <> gamer_id),
  check (gamer_refund is null or gamer_refund <= price + platform_fee),
  check (coach_payout is null or coach_payout <= price)
);
create index on bookings (gamer_id, starts_at);
create index on bookings (coach_id, starts_at);
create index on bookings (status, starts_at);

-- One row per hour a coach is taken, whether by a booking, a hold or a time offered in a reschedule.
-- The primary key is what makes a double booking impossible.
create table taken_hours (
  coach_id uuid not null references coaches,
  starts_at timestamptz not null check (date_trunc('hour', starts_at) = starts_at),
  booking_id uuid not null references bookings on delete cascade,
  reason text not null check (reason in ('booking', 'offer')),
  primary key (coach_id, starts_at)
);
create unique index on taken_hours (booking_id) where reason = 'booking';

create table reschedules (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings on delete cascade,
  requested_by text not null check (requested_by in ('gamer', 'coach')),
  offered timestamptz[] not null check (cardinality(offered) between 1 and 3),
  status text not null default 'open' check (status in ('open', 'accepted', 'declined', 'expired', 'withdrawn')),
  accepted_time timestamptz check (accepted_time = any (offered)),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  check ((status = 'accepted') = (accepted_time is not null))
);
create unique index one_open_request on reschedules (booking_id) where status = 'open';
create unique index one_accepted_move on reschedules (booking_id) where status = 'accepted';

-- Money -------------------------------------------------------------------

create table payments (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings,
  provider text not null check (provider in ('stripe', 'xendit', 'test')),
  provider_ref text not null,
  checkout_url text,
  status text not null default 'open' check (status in ('open', 'paid', 'failed', 'expired')),
  amount int not null check (amount > 0),
  currency text not null references currencies,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  unique (provider, provider_ref)
);
create unique index one_paid_payment on payments (booking_id) where status = 'paid';

create table transfers (                    -- money leaving Harbourly: at most one of each kind per booking
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings,
  kind text not null check (kind in ('refund', 'payout')),
  amount int not null check (amount > 0),
  currency text not null references currencies,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  provider_ref text,
  attempts smallint not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (booking_id, kind)
);

create table provider_events (              -- each provider message is handled once
  provider text not null,
  event_id text not null,
  received_at timestamptz not null default now(),
  primary key (provider, event_id)
);

-- Session -----------------------------------------------------------------

create table messages (
  id bigint generated always as identity primary key,
  booking_id uuid not null references bookings on delete cascade,
  sender_id uuid not null references accounts,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index on messages (booking_id, id);

create table attendance (                   -- written from the call provider's events, never by the browser
  id bigint generated always as identity primary key,
  booking_id uuid not null references bookings on delete cascade,
  account_id uuid not null references accounts,
  joined_at timestamptz not null,
  left_at timestamptz
);
create index on attendance (booking_id);

-- After the session -------------------------------------------------------

create table reviews (
  booking_id uuid primary key references bookings on delete cascade,
  coach_id uuid not null references coaches,
  gamer_id uuid not null references accounts,
  game_id text not null references games,
  stars smallint not null check (stars between 1 and 5),
  body text check (char_length(body) <= 500),
  created_at timestamptz not null default now()
);
create index on reviews (coach_id, created_at desc);

create table disputes (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references bookings,
  filed_by text not null check (filed_by in ('gamer', 'coach')),
  about text not null check (about in ('session', 'payment')),
  reason text not null,
  description text not null check (char_length(description) between 1 and 1000),
  status text not null default 'open' check (status in ('open', 'under_review', 'resolved')),
  outcome text check (outcome in ('refunded', 'paid', 'split', 'answered')),
  respond_by timestamptz,
  response text check (char_length(response) <= 1000),
  responded_at timestamptz,
  auto_refund_at timestamptz,               -- coach no-show with no response in 24 hours
  team_note text,
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  check ((status = 'resolved') = (outcome is not null))
);
create unique index one_open_dispute on disputes (booking_id) where status <> 'resolved';

create table dispute_files (
  dispute_id uuid not null references disputes on delete cascade,
  upload_id uuid not null references uploads,
  side text not null check (side in ('gamer', 'coach')),
  primary key (dispute_id, upload_id)
);

create table coach_incidents (              -- counted privately; the team decides what follows
  id bigint generated always as identity primary key,
  coach_id uuid not null references coaches on delete cascade,
  booking_id uuid not null references bookings,
  kind text not null check (kind in ('cancelled', 'cancelled_late', 'no_show', 'dispute_upheld')),
  created_at timestamptz not null default now(),
  unique (booking_id, kind)
);

create table emails (                       -- outbox: written with the change that causes it, sent after
  id bigint generated always as identity primary key,
  dedupe_key text not null unique,
  account_id uuid not null references accounts on delete cascade,
  kind text not null,
  data jsonb not null default '{}',
  send_after timestamptz not null default now(),
  sent_at timestamptz,
  attempts smallint not null default 0
);
create index on emails (send_after) where sent_at is null;

-- Rules -------------------------------------------------------------------

-- USER-FLOW.md diagram 11, plus two arrows the text describes: a booking nobody joined goes to
-- pending confirmation, and a no-show can be reported while the person waiting is in the session.
create function check_booking_move() returns trigger language plpgsql set search_path = '' as $$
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
  if (new.coach_id, new.gamer_id, new.game_id, new.currency, new.price, new.platform_fee)
     is distinct from (old.coach_id, old.gamer_id, old.game_id, old.currency, old.price, old.platform_fee) then
    raise exception 'The people, game and price of a booking are fixed' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger booking_move before update on bookings for each row execute function check_booking_move();

-- Keeps taken_hours in step with the booking: taken while it is ahead or running, free once it ends.
create function sync_taken_hour() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status in ('pending_payment', 'confirmed', 'in_session') then
    if tg_op = 'INSERT' then
      insert into public.taken_hours values (new.coach_id, new.starts_at, new.id, 'booking');
    elsif new.starts_at <> old.starts_at then
      delete from public.taken_hours where booking_id = new.id;
      insert into public.taken_hours values (new.coach_id, new.starts_at, new.id, 'booking');
    end if;
  elsif tg_op = 'UPDATE' then
    delete from public.taken_hours where booking_id = new.id;
  end if;
  return null;
end $$;
create trigger booking_hour after insert or update of status, starts_at on bookings
  for each row execute function sync_taken_hour();

create function check_price_floor() returns trigger language plpgsql set search_path = '' as $$
declare floor int;
begin
  if new.price is null then return new; end if;
  select c.price_floor into floor from public.accounts a join public.currencies c on c.code = a.currency
    where a.id = new.coach_id;
  if floor is null or new.price < floor then
    raise exception 'Price is below the floor' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger price_floor before insert or update of price on coach_games
  for each row execute function check_price_floor();

-- Who can read what -------------------------------------------------------

do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

grant select on currencies, countries, games to anon, authenticated;
create policy "anyone" on currencies for select using (true);
create policy "anyone" on countries for select using (true);
create policy "anyone" on games for select using (true);

-- Your own records
grant select on accounts, coaches, coach_games, availability, uploads, showcase, bookings,
  reschedules, messages, reviews, disputes, dispute_files to authenticated;
create policy "own" on accounts for select to authenticated using (id = (select auth.uid()));
create policy "own" on coaches for select to authenticated using (id = (select auth.uid()));
create policy "own" on coach_games for select to authenticated using (coach_id = (select auth.uid()));
create policy "own" on availability for select to authenticated using (coach_id = (select auth.uid()));
create policy "own" on uploads for select to authenticated using (owner_id = (select auth.uid()));
create policy "own" on showcase for select to authenticated using (coach_id = (select auth.uid()));

-- Bookings you're part of. A coach never sees one that was not paid for.
create policy "gamer" on bookings for select to authenticated using (gamer_id = (select auth.uid()));
create policy "coach" on bookings for select to authenticated
  using (coach_id = (select auth.uid()) and status not in ('pending_payment', 'expired'));
create policy "own bookings" on reschedules for select to authenticated
  using (exists (select from bookings b where b.id = booking_id));
create policy "own bookings" on messages for select to authenticated
  using (exists (select from bookings b where b.id = booking_id));
create policy "own bookings" on reviews for select to authenticated
  using (exists (select from bookings b where b.id = booking_id));

-- A session problem is seen by both sides; a payment problem only by the person who reported it.
create policy "involved" on disputes for select to authenticated using (exists (
  select from bookings b where b.id = booking_id
    and (about = 'session' or (select auth.uid()) = case filed_by when 'gamer' then b.gamer_id else b.coach_id end)));
create policy "involved" on dispute_files for select to authenticated
  using (exists (select from disputes d where d.id = dispute_id));

-- Public pages read these views, which run as their owner and list only public columns.
create view public_coaches as
  select c.id, a.username, c.display_name, c.bio, a.avatar_path, c.banner_path, c.languages,
         a.country, a.time_zone, a.currency, c.new_coach_until is null as is_new,
         coalesce(r.count, 0)::int as review_count, r.average as rating
  from coaches c join accounts a on a.id = c.id
  left join (select coach_id, count(*) as count, round(avg(stars), 1) as average from reviews group by coach_id) r
    on r.coach_id = c.id
  where c.status = 'live' and a.suspended_at is null and a.deletion_requested_at is null;

create view public_coach_games as
  select g.id, g.coach_id, g.game_id, g.rank, g.price, g.credentials
  from coach_games g join public_coaches c on c.id = g.coach_id
  where g.status = 'approved' and g.price is not null;

create view public_availability as
  select v.* from availability v join public_coaches c on c.id = v.coach_id;

create view public_taken_hours as           -- which hours are gone, never why or by whom
  select t.coach_id, t.starts_at from taken_hours t join public_coaches c on c.id = t.coach_id;

create view public_showcase as
  select s.coach_id, s.position, s.caption, u.path
  from showcase s join uploads u on u.id = s.upload_id join public_coaches c on c.id = s.coach_id
  where u.check_status = 'passed';

create view public_reviews as
  select r.booking_id as id, r.coach_id, a.username, a.avatar_path, r.game_id, r.stars, r.body, r.created_at
  from reviews r join accounts a on a.id = r.gamer_id join public_coaches c on c.id = r.coach_id;

revoke all on public_coaches, public_coach_games, public_availability, public_taken_hours, public_showcase, public_reviews
  from anon, authenticated;
grant select on public_coaches, public_coach_games, public_availability, public_taken_hours, public_showcase, public_reviews
  to anon, authenticated;

-- Reference rows ----------------------------------------------------------

insert into currencies (code, symbol, minor_digits, display_step, per_sgd, price_floor) values
  ('SGD', 'S$', 2, 1, 1, 1000), ('MYR', 'RM', 2, 1, 3.48, 3500), ('PHP', '₱', 2, 10, 42.8, 43000),
  ('IDR', 'Rp', 0, 1000, 12500, null), ('THB', '฿', 2, 10, 25.2, null), ('VND', '₫', 0, 1000, 20200, null),
  ('BND', 'B$', 2, 1, 1, null), ('USD', 'US$', 2, 1, 0.775, null);

insert into countries (code, name, dial_code, currency, time_zone, payout_provider) values
  ('SG', 'Singapore', '+65', 'SGD', 'Asia/Singapore', 'stripe'),
  ('MY', 'Malaysia', '+60', 'MYR', 'Asia/Kuala_Lumpur', 'stripe'),
  ('PH', 'Philippines', '+63', 'PHP', 'Asia/Manila', 'xendit'),
  ('ID', 'Indonesia', '+62', 'IDR', 'Asia/Jakarta', null),
  ('TH', 'Thailand', '+66', 'THB', 'Asia/Bangkok', null),
  ('VN', 'Vietnam', '+84', 'VND', 'Asia/Ho_Chi_Minh', null),
  ('BN', 'Brunei', '+673', 'BND', 'Asia/Brunei', null),
  ('KH', 'Cambodia', '+855', 'USD', 'Asia/Phnom_Penh', null),
  ('LA', 'Laos', '+856', 'USD', 'Asia/Vientiane', null),
  ('MM', 'Myanmar', '+95', 'USD', 'Asia/Yangon', null);

insert into games values
  ('mobile-legends', 'Mobile Legends', 1), ('cod-mobile', 'Call of Duty: Mobile', 2), ('valorant', 'Valorant', 3),
  ('counter-strike-2', 'Counter-Strike 2', 4), ('riftbound', 'Riftbound', 5);
