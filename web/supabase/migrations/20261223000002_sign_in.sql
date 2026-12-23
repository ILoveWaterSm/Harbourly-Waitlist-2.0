-- Signing in. The sign-in provider (Supabase Auth) keeps passwords and Google links in auth.users.
-- Sessions, emailed links, phone checks and attempt limits are ours, so ending a session ends it at once.
-- Only the server touches these tables. Tokens are stored as hashes.

create table sessions (
  token_hash text primary key,
  user_id uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index on sessions (user_id);

create table auth_links (                   -- the links in "Verify your email" and "Reset password"
  token_hash text primary key,
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('verify', 'reset')),
  browser_hash text,                        -- the browser that asked; only it is logged in by the link
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
create index on auth_links (user_id, kind);

create table phone_checks (                 -- the number someone is proving while they set up their account
  user_id uuid primary key references auth.users on delete cascade,
  phone text not null,
  sent_at timestamptz not null default now(),
  verified_at timestamptz
);

create table attempts (
  key text primary key,
  count int not null,
  resets_at timestamptz not null
);

-- "Verify your email" goes out before the account is set up, so emails belong to the sign-in, which has the same id.
alter table emails drop constraint emails_account_id_fkey;
alter table emails add constraint emails_account_id_fkey foreign key (account_id) references auth.users on delete cascade;

-- 18 and over, whatever the page let through.
create function check_age() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.date_of_birth > (now() at time zone 'Pacific/Kiritimati')::date - interval '18 years' then
    raise exception 'Harbourly is for people 18 and over' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger adults_only before insert or update of date_of_birth on accounts for each row execute function check_age();

do $$ declare t text; begin
  foreach t in array array['sessions', 'auth_links', 'phone_checks', 'attempts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
