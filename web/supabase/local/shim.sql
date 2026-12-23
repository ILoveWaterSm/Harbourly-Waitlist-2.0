-- Local and CI only. Supabase already provides all of this; never run it there.
-- The roles are shared by every database on the server, so roles.sql makes them once, first.
create extension pgcrypto;
create schema auth;
create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text unique,
  encrypted_password text,
  email_confirmed_at timestamptz,
  created_at timestamptz not null default now()
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')::uuid
$$;
grant usage on schema auth, public to anon, authenticated, service_role;
-- Supabase opens everything new in public to these roles. Copied here so the tests catch what a migration forgets to close.
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

-- What the stand-in for Twilio Verify remembers (src/lib/services/phone.standin.ts).
create schema standin;
create table standin.phone_codes (phone text primary key, code text not null, sent_at timestamptz not null default now(), tries int not null default 0);

-- What the stand-in for Stripe and Xendit remembers (src/lib/services/payments.standin.ts).
create table standin.payments (
  ref text primary key, payment_id uuid not null, amount int not null, currency text not null, title text not null,
  done_url text not null, stopped_url text not null, status text not null default 'open'
);
-- `state` can be set by a test: waiting, failed, or down (the provider doesn't answer).
create table standin.refunds (id uuid primary key, charge text not null, amount int not null, currency text not null, state text not null default 'sent');

-- What the stand-in for Resend "sent" (src/lib/services/email.standin.ts).
create table standin.emails (key text primary key, recipient text not null, subject text not null, html text not null, plain text not null, sent_at timestamptz not null default now());

-- What the stand-in for LiveKit remembers (src/lib/services/calls.standin.ts): one row per stay in a call.
create table standin.calls (
  visit uuid primary key, room text not null, who text not null, joined_at timestamptz not null, seen_at timestamptz not null default clock_timestamp(),
  mic boolean not null default false, camera boolean not null default false, screen boolean not null default false, nudges int not null default 0,
  how text   -- why they're no longer in it
);

-- The coaches' side of the payment stand-in: what was sent to whom.
create table standin.payouts (id uuid primary key, account text not null, amount int not null, currency text not null, state text not null default 'sent');

-- What the stand-in for Supabase Storage keeps (src/lib/services/files.standin.ts).
create table standin.files (path text primary key, mime text not null, body bytea not null, stored_at timestamptz not null default now());

-- Coaches' accounts with the pretend Stripe and Xendit (src/lib/services/payout-accounts.standin.ts). `state` is changed on /test-payout.
create table standin.payout_accounts (id text primary key, coach uuid not null unique, email text not null, country text not null, state text not null default 'unfinished', done_url text);
