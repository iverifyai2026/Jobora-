-- ---------------------------------------------------------------------------
-- /job/<id>: one job by its ID.
--
-- Returns one of three shapes:
--   { status: 'live', job: { ...same row shape as /api/jobs... } }
--   { status: 'expired' }   when the ID is in the expired (removed) list
--   { status: 'missing' }   when the ID is unknown
--
-- The Worker turns 'expired' into a 410 page ("This job is no longer
-- available") and 'missing' into a 404 page. Safe to run again: create or
-- replace only.
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_job(p_id text)
returns jsonb
language sql
stable
security definer
set search_path = jobora, public
as $$
  with wanted as (
    select nullif(btrim(coalesce(p_id, '')), '') as id
  )
  select case
    when (select id from wanted) is null then jsonb_build_object('status', 'missing')
    when exists (
      select 1 from jobora.jobs j, wanted w where j.job_id = w.id
    ) then jsonb_build_object(
      'status', 'live',
      'job', (
        select jsonb_build_object(
          'job_id', j.job_id,
          'title', j.title,
          'employer', j.employer,
          'city', j.city,
          'country', j.country,
          'lat', round(j.lat::numeric, 5),
          'lng', round(j.lng::numeric, 5),
          'location_source', case
            when j.lat is not null and j.lng is not null then 'job-record'
            else 'unresolved'
          end,
          'pay_min', j.pay_min,
          'pay_max', j.pay_max,
          'pay_currency', j.pay_currency,
          'pay_interval', j.pay_interval,
          'apply_url', coalesce(j.apply_url, j.posting_url),
          'posted_at', to_char(j.posted_at, 'YYYY-MM-DD'),
          'stale', j.stale,
          'role', j.role_derived,
          'seniority', j.seniority_derived,
          'employment_type_derived', j.employment_derived,
          'work_arrangement_derived', j.work_derived
        )
        from jobora.jobs j, wanted w
        where j.job_id = w.id
        limit 1
      )
    )
    when exists (
      select 1 from jobora.expired_jobs e, wanted w where e.job_id = w.id
    ) then jsonb_build_object('status', 'expired')
    else jsonb_build_object('status', 'missing')
  end;
$$;

revoke all on function public.jobora_api_job(text) from public, anon, authenticated;
grant execute on function public.jobora_api_job(text) to service_role;
alter function public.jobora_api_job(text) set statement_timeout = '10s';
