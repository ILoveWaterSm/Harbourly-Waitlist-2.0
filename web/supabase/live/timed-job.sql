-- Run once by the owner in the live project's SQL editor. Not a migration, because it holds a secret and needs Supabase's own extensions.
-- 1. Make a long random secret, and save it in Vercel as JOBS_SECRET.
-- 2. Put the same secret below, then run this. Running it again replaces the job; to change the secret, edit it in the Vault.
create extension if not exists pg_cron;
create extension if not exists pg_net;
select vault.create_secret('PUT-THE-SECRET-HERE', 'jobs_secret');
select cron.schedule('harbourly-every-minute', '* * * * *', $$
  select net.http_post(
    url := 'https://app.harbourly.gg/api/jobs',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'jobs_secret')),
    timeout_milliseconds := 60000)
$$);
-- To see how it's going: select status_code, error_msg, created from net._http_response order by created desc limit 10;
-- To keep the run history small: select cron.schedule('harbourly-tidy-history', '30 19 * * *', $$ delete from cron.job_run_details where end_time < now() - interval '7 days' $$);
