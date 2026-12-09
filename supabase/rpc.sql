-- Jobora: PostgREST RPC layer for the Cloudflare Worker.
--
-- The Worker no longer opens a PostgreSQL connection (no Hyperdrive, no Direct
-- TCP). It calls these functions over HTTPS at
--   POST {SUPABASE_URL}/rest/v1/rpc/<function>
-- with a server-side key. They live in `public` because that is the schema
-- PostgREST exposes by default, and they are SECURITY DEFINER so the Worker's
-- service key never needs privileges on schema `jobora` directly.
--
-- Additive only: no existing table, row, index or trigger is modified. The
-- schema, the 51,753 stored jobs and the tombstone/quota rules stay as they are.
--
-- Apply with the Supabase SQL editor (or the dashboard's SQL tool) once per
-- project. Re-running is safe: every statement is CREATE OR REPLACE.
--
-- Then apply supabase/optimize.sql. It adds the stored label columns that make
-- /api/jobs fast, gives the sync functions their weekly argument, and adds the
-- `jobora_api_seen` helper the Worker uses to skip jobs it already has.

-- ---------------------------------------------------------------------------
-- Reads
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_health()
returns jsonb
language sql
stable
security definer
set search_path = jobora, public
as $$
  select jsonb_build_object(
    'ok', true,
    'jobs', (select count(*)::int from jobora.jobs)
  );
$$;

-- Distinct country codes present in the table. The Worker turns these into
-- English names with Intl.DisplayNames and resolves the `country` filter.
create or replace function public.jobora_api_countries()
returns jsonb
language sql
stable
security definer
set search_path = jobora, public
as $$
  select coalesce(jsonb_agg(code order by code), '[]'::jsonb)
  from (select distinct country as code from jobora.jobs where country is not null) codes;
$$;

-- The whole /api/jobs query: filters, derived role/seniority/employment/work
-- labels, totals, bbox and pagination. This is the same SQL the Worker used to
-- send over pg, so its behaviour is unchanged.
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
  scoped as (
    select
      j.*,
      case
        when position('engineer' in lower(j.title)) > 0 or position('developer' in lower(j.title)) > 0
          or position('devops' in lower(j.title)) > 0 or position('architect' in lower(j.title)) > 0
          or position('programmer' in lower(j.title)) > 0 or position('software' in lower(j.title)) > 0
          or position('backend' in lower(j.title)) > 0 or position('frontend' in lower(j.title)) > 0
          or position('full-stack' in lower(j.title)) > 0 or position('fullstack' in lower(j.title)) > 0
          or position('qa ' in lower(j.title)) > 0 or position('tester' in lower(j.title)) > 0 then 'Engineering'
        when position('designer' in lower(j.title)) > 0 or position('ux ' in lower(j.title)) > 0
          or position('ui/ux' in lower(j.title)) > 0 or position('graphic design' in lower(j.title)) > 0 then 'Design'
        when position('product manager' in lower(j.title)) > 0 or position('product owner' in lower(j.title)) > 0
          or position('product lead' in lower(j.title)) > 0 or position('product director' in lower(j.title)) > 0 then 'Product'
        when position('data' in lower(j.title)) > 0 or position('machine learning' in lower(j.title)) > 0
          or position('analyst' in lower(j.title)) > 0 or position('scientist' in lower(j.title)) > 0
          or position('analytics' in lower(j.title)) > 0 then 'Data'
        when position('sales' in lower(j.title)) > 0 or position('account executive' in lower(j.title)) > 0
          or position('business development' in lower(j.title)) > 0 or position('sdr' in lower(j.title)) > 0 then 'Sales'
        when position('marketing' in lower(j.title)) > 0 or position('growth' in lower(j.title)) > 0
          or position('content' in lower(j.title)) > 0 or position('seo' in lower(j.title)) > 0
          or position('brand' in lower(j.title)) > 0 or position('social media' in lower(j.title)) > 0
          or position('communications' in lower(j.title)) > 0 then 'Marketing'
        when position('financ' in lower(j.title)) > 0 or position('accountant' in lower(j.title)) > 0
          or position('accounting' in lower(j.title)) > 0 or position('audit' in lower(j.title)) > 0
          or position('treasury' in lower(j.title)) > 0 or position('tax ' in lower(j.title)) > 0 then 'Finance'
        when position('operations' in lower(j.title)) > 0 or position('support' in lower(j.title)) > 0
          or position('success' in lower(j.title)) > 0 or position('recruit' in lower(j.title)) > 0
          or position('talent' in lower(j.title)) > 0 or position('human resources' in lower(j.title)) > 0
          or position('logistics' in lower(j.title)) > 0 or position('coordinator' in lower(j.title)) > 0
          or position('administrator' in lower(j.title)) > 0 or position('manager' in lower(j.title)) > 0
          or position('specialist' in lower(j.title)) > 0 or position('officer' in lower(j.title)) > 0
          or position('technician' in lower(j.title)) > 0 or position('agent' in lower(j.title)) > 0 then 'Operations'
        else null
      end as role_derived,
      case
        when position('staff ' in lower(j.title)) > 0 or position('principal' in lower(j.title)) > 0
          or position('director' in lower(j.title)) > 0 or position('head of' in lower(j.title)) > 0
          or position('vp ' in lower(j.title)) > 0 then 'Staff'
        when position('senior' in lower(j.title)) > 0 or position('sr.' in lower(j.title)) > 0
          or position('sr ' in lower(j.title)) > 0 or position('lead' in lower(j.title)) > 0 then 'Senior'
        when position('junior' in lower(j.title)) > 0 or position('intern' in lower(j.title)) > 0
          or position('entry' in lower(j.title)) > 0 or position('graduate' in lower(j.title)) > 0
          or position('trainee' in lower(j.title)) > 0 or position('apprentice' in lower(j.title)) > 0 then 'Junior'
        else null
      end as seniority_derived,
      case
        when j.employment_type is null then null
        when position('intern' in lower(j.employment_type)) > 0 then 'Internship'
        when position('part' in lower(j.employment_type)) > 0 then 'Part-time'
        when position('contract' in lower(j.employment_type)) > 0
          or position('temporary' in lower(j.employment_type)) > 0
          or position('freelance' in lower(j.employment_type)) > 0 then 'Contract'
        when position('full' in lower(j.employment_type)) > 0 then 'Full-time'
        else null
      end as employment_derived,
      case
        when j.work_arrangement = 'remote' then 'Remote'
        when j.work_arrangement = 'hybrid' then 'Hybrid'
        when j.work_arrangement is null then null
        else 'On-site'
      end as work_derived
    from jobora.jobs j, f
    where (f.j->>'q' is null
           or j.title ilike f.j->>'q'
           or j.employer ilike f.j->>'q'
           or j.city ilike f.j->>'q')
      and (f.j->>'country' is null or j.country = f.j->>'country')
      and (f.j->>'hiring_now' is null or j.stale = false)
  ),
  filtered as (
    select s.*
    from scoped s, f
    where (f.j->>'role' is null or s.role_derived = f.j->>'role')
      and (f.j->>'work_type' is null or s.work_derived = f.j->>'work_type')
      and (f.j->>'employment_type' is null or s.employment_derived = f.j->>'employment_type')
  ),
  totals as (
    select
      count(*)::int as total,
      count(*) filter (where lat is null or lng is null)::int as unresolved
    from filtered
  ),
  paged as (
    select f2.*
    from filtered f2, f
    where f2.lat is not null
      and f2.lng is not null
      and (f.j->>'south' is null
           or f2.lat between (f.j->>'south')::double precision and (f.j->>'north')::double precision)
      and (f.j->>'west' is null
           or case
                when (f.j->>'west')::double precision <= (f.j->>'east')::double precision
                  then f2.lng between (f.j->>'west')::double precision and (f.j->>'east')::double precision
                else f2.lng >= (f.j->>'west')::double precision
                  or f2.lng <= (f.j->>'east')::double precision
              end)
    order by f2.posted_at desc nulls last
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
            'lat', p.lat,
            'lng', p.lng,
            'work_arrangement', p.work_arrangement,
            'employment_type', p.employment_type,
            'pay_min', p.pay_min,
            'pay_max', p.pay_max,
            'pay_currency', p.pay_currency,
            'pay_interval', p.pay_interval,
            'apply_url', p.apply_url,
            'posting_url', p.posting_url,
            'posted_at', p.posted_at,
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

-- The sync's read side: resumable cursors plus the month's spent records.
create or replace function public.jobora_api_sync_read(p_month text)
returns jsonb
language sql
stable
security definer
set search_path = jobora, public
as $$
  select jsonb_build_object(
    'cursor', (select value from jobora.sync_state where key = 'changes.cursor'),
    'since', (select value from jobora.sync_state where key = 'changes.since'),
    'used', coalesce((select records from jobora.quota_ledger where month = p_month), 0)
  );
$$;

-- ---------------------------------------------------------------------------
-- Sync writes
-- ---------------------------------------------------------------------------

-- A session advisory lock cannot survive PostgREST (every call is its own
-- connection), so overlap protection is a single atomic row in sync_state: one
-- writer claims it, and a claim older than the TTL can be taken over.
create or replace function public.jobora_api_sync_lock(p_owner text, p_ttl_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = jobora, public
as $$
declare
  acquired boolean;
begin
  insert into jobora.sync_state (key, value, updated_at)
  values ('sync.lock', coalesce(p_owner, 'unknown'), now())
  on conflict (key) do update
    set value = excluded.value,
        updated_at = excluded.updated_at
    where jobora.sync_state.updated_at
      < now() - make_interval(secs => greatest(30, coalesce(p_ttl_seconds, 600)))
  returning true into acquired;

  return coalesce(acquired, false);
end;
$$;

create or replace function public.jobora_api_sync_unlock(p_owner text)
returns boolean
language plpgsql
security definer
set search_path = jobora, public
as $$
begin
  delete from jobora.sync_state
  where key = 'sync.lock' and value = p_owner;
  return true;
end;
$$;

-- One changes page applied atomically: upserts, tombstones + deletes, cursors
-- and quota accounting commit together or not at all. A job id that is already
-- tombstoned is still dropped by the existing before-insert trigger.
create or replace function public.jobora_api_sync_write(
  p_rows jsonb,
  p_expired_ids text[],
  p_expired_at text,
  p_cursor text,
  p_since text,
  p_month text,
  p_charge integer,
  p_api_used integer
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

  return jsonb_build_object('upserted', upserted, 'expiredRemoved', removed);
end;
$$;

-- Safety net: rows explicitly marked expired. Jobs are never removed merely
-- because their currentness is uncertain.
create or replace function public.jobora_api_purge_expired()
returns integer
language plpgsql
security definer
set search_path = jobora, public
as $$
declare
  removed int := 0;
begin
  delete from jobora.jobs where expired_at is not null;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: service key only. anon/authenticated get nothing.
-- ---------------------------------------------------------------------------

revoke all on function public.jobora_api_health() from public, anon, authenticated;
revoke all on function public.jobora_api_countries() from public, anon, authenticated;
revoke all on function public.jobora_api_jobs(jsonb, integer) from public, anon, authenticated;
revoke all on function public.jobora_api_sync_read(text) from public, anon, authenticated;
revoke all on function public.jobora_api_sync_lock(text, integer) from public, anon, authenticated;
revoke all on function public.jobora_api_sync_unlock(text) from public, anon, authenticated;
revoke all on function public.jobora_api_sync_write(jsonb, text[], text, text, text, text, integer, integer) from public, anon, authenticated;
revoke all on function public.jobora_api_purge_expired() from public, anon, authenticated;

grant execute on function public.jobora_api_health() to service_role;
grant execute on function public.jobora_api_countries() to service_role;
grant execute on function public.jobora_api_jobs(jsonb, integer) to service_role;
grant execute on function public.jobora_api_sync_read(text) to service_role;
grant execute on function public.jobora_api_sync_lock(text, integer) to service_role;
grant execute on function public.jobora_api_sync_unlock(text) to service_role;
grant execute on function public.jobora_api_sync_write(jsonb, text[], text, text, text, text, integer, integer) to service_role;
grant execute on function public.jobora_api_purge_expired() to service_role;

-- ---------------------------------------------------------------------------
-- Timeouts
-- ---------------------------------------------------------------------------

-- PostgREST runs every call in a session that inherits the `authenticator`
-- role's 8s statement_timeout, which is too tight for a 5,000-row /api/jobs
-- response (measured ~4.2s before serialisation). A function-level setting
-- overrides the session default while keeping a hard bound of its own.
alter function public.jobora_api_jobs(jsonb, integer) set statement_timeout = '30s';
alter function public.jobora_api_sync_write(jsonb, text[], text, text, text, text, integer, integer) set statement_timeout = '30s';
alter function public.jobora_api_purge_expired() set statement_timeout = '30s';
