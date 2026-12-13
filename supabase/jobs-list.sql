-- ---------------------------------------------------------------------------
-- /api/jobs?list=true: the list view behind the globe.
--
-- The map can only draw a job that has coordinates. The list must show every
-- match, so this function is the same filter set as jobora_api_jobs without the
-- bounding box and without the lat/lng requirement. Rows come back newest
-- first, so a visitor sees the freshest roles before an account exists.
--
-- The row shape is identical to jobora_api_jobs, so the Worker maps both
-- answers with the same code. Safe to run again: create or replace only.
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_job_list(p_filters jsonb, p_limit integer)
returns jsonb
language sql
stable
security definer
set search_path = jobora, public
as $$
  with f as (
    select coalesce(p_filters, '{}'::jsonb) as j
  ),
  matched as (
    select j.*
    from jobora.jobs j, f
    where (f.j->>'q' is null
           or j.title ilike f.j->>'q'
           or j.employer ilike f.j->>'q'
           or j.city ilike f.j->>'q')
      and (f.j->>'country' is null or j.country = f.j->>'country')
      and (f.j->>'hiring_now' is null or j.stale = false)
      and (f.j->>'role' is null or j.role_derived = f.j->>'role')
      and (f.j->>'work_type' is null or j.work_derived = f.j->>'work_type')
      and (f.j->>'employment_type' is null or j.employment_derived = f.j->>'employment_type')
  ),
  totals as (
    select
      count(*)::int as total,
      count(*) filter (where lat is null or lng is null)::int as unresolved
    from matched
  ),
  paged as (
    select m.*
    from matched m
    order by m.posted_at desc nulls last
    limit greatest(1, least(500, coalesce(p_limit, 300)))
  )
  select jsonb_build_object(
    'jobs', coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'job_id', p.job_id,
            'title', p.title,
            'employer', p.employer,
            'city', p.city,
            'country', p.country,
            'lat', round(p.lat::numeric, 5),
            'lng', round(p.lng::numeric, 5),
            'pay_min', p.pay_min,
            'pay_max', p.pay_max,
            'pay_currency', p.pay_currency,
            'pay_interval', p.pay_interval,
            'apply_url', coalesce(p.apply_url, p.posting_url),
            'posted_at', to_char(p.posted_at, 'YYYY-MM-DD'),
            'stale', p.stale,
            'role', p.role_derived,
            'seniority', p.seniority_derived,
            'employment_type_derived', p.employment_derived,
            'work_arrangement_derived', p.work_derived
          )
          order by p.posted_at desc nulls last
        )
        from paged p
      ),
      '[]'::jsonb
    ),
    'total', (select total from totals),
    'unresolvedCount', (select unresolved from totals)
  );
$$;

revoke all on function public.jobora_api_job_list(jsonb, integer) from public, anon, authenticated;
grant execute on function public.jobora_api_job_list(jsonb, integer) to service_role;
alter function public.jobora_api_job_list(jsonb, integer) set statement_timeout = '30s';
