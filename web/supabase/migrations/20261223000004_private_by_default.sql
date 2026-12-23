-- Supabase gives visitors and signed-in people full rights to everything new in public, functions included,
-- which its API would then offer to the internet. From here on, new things are private until a migration grants them.

alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
-- Postgres itself lets everyone run a new function. That default can only be changed for all schemas at once.
alter default privileges revoke execute on functions from public;

-- What exists already. Tables and views were closed as they were made. Triggers still fire: they don't need this right.
revoke all on all sequences in schema public from public, anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
