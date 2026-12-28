-- Refresh worker state and schedule for supabase/functions/refresh-jobs.
--
-- Supabase Edge Functions allow about 2 seconds of CPU per worker.
-- refresh-jobs therefore does one small CPU-bounded slice per invocation, and
-- pg_cron invokes it every minute. Each active board is picked oldest first
-- (last_refreshed_at), so every board, large or small, is refreshed inside the
-- 6 hour window and no board can be skipped by a slow pass.

alter table public.companies_to_track
  add column if not exists last_refreshed_at timestamptz;

create index if not exists companies_to_track_refresh_idx
  on public.companies_to_track (last_refreshed_at asc nulls first, id asc)
  where is_active;

alter table public.jobs_refresh_state
  add column if not exists lock_owner text,
  add column if not exists lock_until timestamptz,
  add column if not exists remotive_refreshed_at timestamptz;

-- cron.schedule with an existing name replaces that job in place.
select cron.schedule(
  'jobora-refresh',
  '* * * * *',
  $job$
    select net.http_post(
      url := 'https://bgotohnshyebnfgotjkj.supabase.co/functions/v1/refresh-jobs',
      headers := '{"Content-Type": "application/json"}'::jsonb,
      body := '{"trigger": "cron"}'::jsonb,
      timeout_milliseconds := 120000
    );
  $job$
);
