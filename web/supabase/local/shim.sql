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
