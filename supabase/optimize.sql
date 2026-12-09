-- Jobora: speed and collection policy.
--
-- Apply this file once after supabase/rpc.sql, in the SQL editor or with psql.
-- It is additive and idempotent: nothing is dropped except the two sync
-- functions whose argument list changes (they are re-created with defaults in
-- the same transaction, so an older Worker call still resolves).
--
-- What it changes
--   1. The role / seniority / employment / work labels become stored generated
--      columns. Before this, every /api/jobs call ran ~60 position() checks on
--      every one of the 51,753 rows (measured 4.0 s per call). The labels are
--      now computed once, on write.
--   2. `jobora_api_jobs` applies the bounding box before anything else, so the
--      row count that reaches the JSON builder is the viewport, not the table.
--   3. The quota ledger records a week key ('2026-W50') next to the month key,
--      so a run can be limited to 20,000 records per week.
--   4. `jobora_api_seen` lets the Worker skip jobs already stored with the same
--      job_updated_at, so a job is never collected twice.
--   5. `jobora_api_purge_expired` also removes rows the provider marks as not
--      current, not only rows with an `expired_at`.

begin;

-- ---------------------------------------------------------------------------
-- 1. Stored label columns
-- ---------------------------------------------------------------------------

do $$
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'jobora' and table_name = 'jobs' and column_name = 'role_derived'
  ) then
    alter table jobora.jobs add column role_derived text generated always as (
      case
        when position('engineer' in lower(title)) > 0 or position('developer' in lower(title)) > 0
          or position('devops' in lower(title)) > 0 or position('architect' in lower(title)) > 0
          or position('programmer' in lower(title)) > 0 or position('software' in lower(title)) > 0
          or position('backend' in lower(title)) > 0 or position('frontend' in lower(title)) > 0
          or position('full-stack' in lower(title)) > 0 or position('fullstack' in lower(title)) > 0
          or position('qa ' in lower(title)) > 0 or position('tester' in lower(title)) > 0 then 'Engineering'
        when position('designer' in lower(title)) > 0 or position('ux ' in lower(title)) > 0
          or position('ui/ux' in lower(title)) > 0 or position('graphic design' in lower(title)) > 0 then 'Design'
        when position('product manager' in lower(title)) > 0 or position('product owner' in lower(title)) > 0
          or position('product lead' in lower(title)) > 0 or position('product director' in lower(title)) > 0 then 'Product'
        when position('data' in lower(title)) > 0 or position('machine learning' in lower(title)) > 0
          or position('analyst' in lower(title)) > 0 or position('scientist' in lower(title)) > 0
          or position('analytics' in lower(title)) > 0 then 'Data'
        when position('sales' in lower(title)) > 0 or position('account executive' in lower(title)) > 0
          or position('business development' in lower(title)) > 0 or position('sdr' in lower(title)) > 0 then 'Sales'
        when position('marketing' in lower(title)) > 0 or position('growth' in lower(title)) > 0
          or position('content' in lower(title)) > 0 or position('seo' in lower(title)) > 0
          or position('brand' in lower(title)) > 0 or position('social media' in lower(title)) > 0
          or position('communications' in lower(title)) > 0 then 'Marketing'
        when position('financ' in lower(title)) > 0 or position('accountant' in lower(title)) > 0
          or position('accounting' in lower(title)) > 0 or position('audit' in lower(title)) > 0
          or position('treasury' in lower(title)) > 0 or position('tax ' in lower(title)) > 0 then 'Finance'
        when position('operations' in lower(title)) > 0 or position('support' in lower(title)) > 0
          or position('success' in lower(title)) > 0 or position('recruit' in lower(title)) > 0
          or position('talent' in lower(title)) > 0 or position('human resources' in lower(title)) > 0
          or position('logistics' in lower(title)) > 0 or position('coordinator' in lower(title)) > 0
          or position('administrator' in lower(title)) > 0 or position('manager' in lower(title)) > 0
          or position('specialist' in lower(title)) > 0 or position('officer' in lower(title)) > 0
          or position('technician' in lower(title)) > 0 or position('agent' in lower(title)) > 0 then 'Operations'
        else null
      end
    ) stored;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'jobora' and table_name = 'jobs' and column_name = 'seniority_derived'
  ) then
    alter table jobora.jobs add column seniority_derived text generated always as (
      case
        when position('staff ' in lower(title)) > 0 or position('principal' in lower(title)) > 0
          or position('director' in lower(title)) > 0 or position('head of' in lower(title)) > 0
          or position('vp ' in lower(title)) > 0 then 'Staff'
        when position('senior' in lower(title)) > 0 or position('sr.' in lower(title)) > 0
          or position('sr ' in lower(title)) > 0 or position('lead' in lower(title)) > 0 then 'Senior'
        when position('junior' in lower(title)) > 0 or position('intern' in lower(title)) > 0
          or position('entry' in lower(title)) > 0 or position('graduate' in lower(title)) > 0
          or position('trainee' in lower(title)) > 0 or position('apprentice' in lower(title)) > 0 then 'Junior'
        else null
      end
    ) stored;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'jobora' and table_name = 'jobs' and column_name = 'employment_derived'
  ) then
    alter table jobora.jobs add column employment_derived text generated always as (
      case
        when employment_type is null then null
        when position('intern' in lower(employment_type)) > 0 then 'Internship'
        when position('part' in lower(employment_type)) > 0 then 'Part-time'
        when position('contract' in lower(employment_type)) > 0
          or position('temporary' in lower(employment_type)) > 0
          or position('freelance' in lower(employment_type)) > 0 then 'Contract'
        when position('full' in lower(employment_type)) > 0 then 'Full-time'
        else null
      end
    ) stored;
  end if;

  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'jobora' and table_name = 'jobs' and column_name = 'work_derived'
  ) then
    alter table jobora.jobs add column work_derived text generated always as (
      case
        when work_arrangement = 'remote' then 'Remote'
        when work_arrangement = 'hybrid' then 'Hybrid'
        when work_arrangement is null then null
        else 'On-site'
      end
    ) stored;
  end if;
end $$;

create index if not exists jobora_jobs_role_idx on jobora.jobs (role_derived);
create index if not exists jobora_jobs_work_idx on jobora.jobs (work_derived);
create index if not exists jobora_jobs_employment_idx on jobora.jobs (employment_derived);

-- /api/jobs filters on lat/lng and sorts by posted_at; this covers the common
-- "give me the newest N rows that have coordinates" case.
create index if not exists jobora_jobs_mappable_idx
  on jobora.jobs (posted_at desc nulls last)
  where lat is not null and lng is not null;

-- Case-insensitive search for q. Without this, `ilike '%x%'` scans all rows.
create extension if not exists pg_trgm;
create index if not exists jobora_jobs_title_trgm_idx on jobora.jobs using gin (lower(title) gin_trgm_ops);
create index if not exists jobora_jobs_employer_trgm_idx on jobora.jobs using gin (lower(employer) gin_trgm_ops);
create index if not exists jobora_jobs_city_trgm_idx on jobora.jobs using gin (lower(city) gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- 2. /api/jobs: bounding box first, no label derivation at read time
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_jobs(p_filters jsonb, p_limit integer)
returns jsonb
language sql
stable
security definer
set search_path = jobora, public
as $$
  with f as (
    select coalesce(p_filters, '{}'::jsonb) as j
  ),
  -- Every filter that does not depend on the map window. The labels are stored
  -- columns, so this step is a plain comparison.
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
    from matched m, f
    where m.lat is not null
      and m.lng is not null
      and (f.j->>'south' is null
           or m.lat between (f.j->>'south')::double precision and (f.j->>'north')::double precision)
      and (f.j->>'west' is null
           or case
                when (f.j->>'west')::double precision <= (f.j->>'east')::double precision
                  then m.lng between (f.j->>'west')::double precision and (f.j->>'east')::double precision
                else m.lng >= (f.j->>'west')::double precision
                  or m.lng <= (f.j->>'east')::double precision
              end)
    order by m.posted_at desc nulls last
    limit greatest(1, least(5000, coalesce(p_limit, 2500)))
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
            -- Five decimals is about one metre: enough for a marker, and
            -- shorter on the wire than a double's full 17 digits.
            'lat', round(p.lat::numeric, 5),
            'lng', round(p.lng::numeric, 5),
            'pay_min', p.pay_min,
            'pay_max', p.pay_max,
            'pay_currency', p.pay_currency,
            'pay_interval', p.pay_interval,
            -- One link only: the apply URL, or the posting URL when there is no
            -- apply URL. The raw work arrangement and employment type are not
            -- sent because the derived labels below replace them.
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

alter function public.jobora_api_jobs(jsonb, integer) set statement_timeout = '30s';

-- ---------------------------------------------------------------------------
-- 3. Weekly record ledger
-- ---------------------------------------------------------------------------

drop function if exists public.jobora_api_sync_read(text);

create or replace function public.jobora_api_sync_read(p_month text, p_week text default null)
returns jsonb
language sql
stable
security definer
set search_path = jobora, public
as $$
  select jsonb_build_object(
    'cursor', (select value from jobora.sync_state where key = 'changes.cursor'),
    'since', (select value from jobora.sync_state where key = 'changes.since'),
    'used', coalesce((select records from jobora.quota_ledger where month = p_month), 0),
    'weekUsed',
      case
        when p_week is null then 0
        else coalesce((select records from jobora.quota_ledger where month = p_week), 0)
      end
  );
$$;

drop function if exists public.jobora_api_sync_write(jsonb, text[], text, text, text, text, integer, integer);

create or replace function public.jobora_api_sync_write(
  p_rows jsonb,
  p_expired_ids text[],
  p_expired_at text,
  p_cursor text,
  p_since text,
  p_month text,
  p_charge integer,
  p_api_used integer,
  p_week text default null,
  p_week_charge integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = jobora, public
as $$
declare
  upserted int := 0;
  removed int := 0;
begin
  if coalesce(jsonb_array_length(coalesce(p_rows, '[]'::jsonb)), 0) > 0 then
    with source as (
      select * from jsonb_to_recordset(p_rows) as x(
        job_id text, title text, employer text, city text, region text, country text,
        lat double precision, lng double precision, work_arrangement text, employment_type text,
        pay_min double precision, pay_max double precision, pay_currency text, pay_interval text,
        apply_url text, posting_url text, currentness text, stale boolean,
        posted_at text, first_seen_at text, updated_at text, fetched_at text
      )
    ), written as (
      insert into jobora.jobs (
        job_id, title, employer, city, region, country, lat, lng,
        work_arrangement, employment_type, pay_min, pay_max, pay_currency, pay_interval,
        apply_url, posting_url, currentness, stale, posted_at, first_seen_at, updated_at, fetched_at
      )
      select
        job_id, title, employer, city, region, country, lat, lng,
        work_arrangement, employment_type, pay_min, pay_max, pay_currency, pay_interval,
        apply_url, posting_url, coalesce(currentness, 'current'), coalesce(stale, false),
        jobora.try_timestamptz(posted_at),
        jobora.try_timestamptz(first_seen_at),
        jobora.try_timestamptz(updated_at),
        coalesce(jobora.try_timestamptz(fetched_at), now())
      from source
      on conflict (job_id) do update set
        title = excluded.title,
        employer = excluded.employer,
        city = excluded.city,
        region = excluded.region,
        country = excluded.country,
        lat = excluded.lat,
        lng = excluded.lng,
        work_arrangement = excluded.work_arrangement,
        employment_type = excluded.employment_type,
        pay_min = excluded.pay_min,
        pay_max = excluded.pay_max,
        pay_currency = excluded.pay_currency,
        pay_interval = excluded.pay_interval,
        apply_url = excluded.apply_url,
        posting_url = excluded.posting_url,
        currentness = excluded.currentness,
        stale = excluded.stale,
        posted_at = excluded.posted_at,
        first_seen_at = coalesce(jobora.jobs.first_seen_at, excluded.first_seen_at),
        updated_at = excluded.updated_at,
        fetched_at = excluded.fetched_at
      returning 1
    )
    select count(*)::int into upserted from written;
  end if;

  if coalesce(array_length(p_expired_ids, 1), 0) > 0 then
    insert into jobora.expired_jobs (job_id, expired_at)
    select unnest(p_expired_ids), coalesce(jobora.try_timestamptz(p_expired_at), now())
    on conflict (job_id) do nothing;

    delete from jobora.jobs where job_id = any(p_expired_ids);
    get diagnostics removed = row_count;
  end if;

  if p_cursor is not null then
    insert into jobora.sync_state (key, value, updated_at)
    values ('changes.cursor', p_cursor, now())
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  end if;

  if p_since is not null then
    insert into jobora.sync_state (key, value, updated_at)
    values ('changes.since', p_since, now())
    on conflict (key) do update set value = excluded.value, updated_at = excluded.updated_at;
  end if;

  if coalesce(p_charge, 0) > 0 then
    insert into jobora.quota_ledger (month, records, updated_at)
    values (p_month, p_charge, now())
    on conflict (month) do update
      set records = jobora.quota_ledger.records + excluded.records,
          updated_at = excluded.updated_at;
  end if;

  -- The API's own monthly figure can only raise the ledger, never lower it.
  if p_api_used is not null and p_month is not null then
    insert into jobora.quota_ledger (month, records, updated_at)
    values (p_month, p_api_used, now())
    on conflict (month) do update
      set records = greatest(jobora.quota_ledger.records, excluded.records),
          updated_at = excluded.updated_at;
  end if;

  -- Same ledger, different key: '2026-W50' holds the records spent this week.
  if p_week is not null and coalesce(p_week_charge, 0) > 0 then
    insert into jobora.quota_ledger (month, records, updated_at)
    values (p_week, p_week_charge, now())
    on conflict (month) do update
      set records = jobora.quota_ledger.records + excluded.records,
          updated_at = excluded.updated_at;
  end if;

  return jsonb_build_object('upserted', upserted, 'expiredRemoved', removed);
end;
$$;

alter function public.jobora_api_sync_write(jsonb, text[], text, text, text, text, integer, integer, text, integer)
  set statement_timeout = '30s';

-- ---------------------------------------------------------------------------
-- 4. "Do we already have this job, unchanged?"
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_seen(p_ids text[])
returns jsonb
language sql
stable
security definer
set search_path = jobora, public
as $$
  select coalesce(
    jsonb_object_agg(job_id, coalesce(updated_at::text, '')),
    '{}'::jsonb
  )
  from jobora.jobs
  where job_id = any(coalesce(p_ids, '{}'::text[]));
$$;

-- ---------------------------------------------------------------------------
-- 5. Expiry: an explicit expired event, a stale row, or a not-current row
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_purge_expired()
returns integer
language plpgsql
security definer
set search_path = jobora, public
as $$
declare
  removed int := 0;
begin
  -- Remember the ids first, so a job that is still in the changes feed cannot
  -- be written back after it is removed.
  insert into jobora.expired_jobs (job_id, expired_at)
  select job_id, coalesce(expired_at, now())
  from jobora.jobs
  where expired_at is not null or currentness is distinct from 'current'
  on conflict (job_id) do nothing;

  delete from jobora.jobs
  where expired_at is not null or currentness is distinct from 'current';
  get diagnostics removed = row_count;

  return removed;
end;
$$;

alter function public.jobora_api_purge_expired() set statement_timeout = '30s';

-- ---------------------------------------------------------------------------
-- Grants for the re-created functions (service key only)
-- ---------------------------------------------------------------------------

revoke all on function public.jobora_api_sync_read(text, text) from public, anon, authenticated;
revoke all on function public.jobora_api_sync_write(jsonb, text[], text, text, text, text, integer, integer, text, integer) from public, anon, authenticated;
revoke all on function public.jobora_api_seen(text[]) from public, anon, authenticated;

grant execute on function public.jobora_api_sync_read(text, text) to service_role;
grant execute on function public.jobora_api_sync_write(jsonb, text[], text, text, text, text, integer, integer, text, integer) to service_role;
grant execute on function public.jobora_api_seen(text[]) to service_role;

commit;
