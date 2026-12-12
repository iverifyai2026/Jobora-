-- Jobora: the freehire source.
--
-- freehire (https://freehire.me) is a second job feed. Its jobs are collected
-- only for remote roles and startups first, and a job already stored from
-- Headcount Labs is never stored a second time.
--
-- Additive and idempotent: it adds one column, three indexes and five
-- service-only functions. No existing row is changed except that the new
-- `source` column is filled with its default value.
--
-- Apply once with the Supabase SQL editor, or with the migration tool.

-- ---------------------------------------------------------------------------
-- Which feed a row came from
-- ---------------------------------------------------------------------------

alter table jobora.jobs
  add column if not exists source text not null default 'headcount';

create index if not exists jobora_jobs_source_idx on jobora.jobs (source);

-- Dedupe key. The same employer and title from two feeds is one job.
create or replace function jobora.normalize_label(value text)
returns text
language sql
immutable
as $$
  select nullif(
    btrim(regexp_replace(lower(coalesce(value, '')), '[^a-z0-9]+', ' ', 'g')),
    ''
  )
$$;

create index if not exists jobora_jobs_dedupe_idx
  on jobora.jobs (jobora.normalize_label(employer), jobora.normalize_label(title));

-- sync_state.value is text: the older keys hold a plain string, the freehire
-- counters hold JSON. This keeps both readable without a cast error.
create or replace function jobora.try_jsonb(value text)
returns jsonb
language plpgsql
immutable
as $$
begin
  return value::jsonb;
exception when others then
  return null;
end;
$$;

-- freehire publishes a city and a country but no coordinates. A new row takes
-- the average position of the rows already stored in that same city, then in
-- that country when it names no city (most remote roles), so a job is placed by
-- a real place and never by a guess.
create index if not exists jobora_jobs_city_country_idx
  on jobora.jobs (lower(city), country);

-- ---------------------------------------------------------------------------
-- Read: the two counters the Worker checks before it spends a request
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_freehire_read(p_day text)
returns jsonb
language sql
stable
security definer
set search_path = jobora, public
as $$
  select jsonb_build_object(
    'day', p_day,
    'dayInserted', coalesce((
      select (jobora.try_jsonb(value)->>'inserted')::int
      from jobora.sync_state
      where key = 'freehire.day' and jobora.try_jsonb(value)->>'day' = p_day
    ), 0),
    'backfillInserted', coalesce((
      select (jobora.try_jsonb(value)->>'inserted')::int
      from jobora.sync_state
      where key = 'freehire.backfill'
    ), 0),
    'backfillTarget', coalesce((
      select (jobora.try_jsonb(value)->>'target')::int
      from jobora.sync_state
      where key = 'freehire.backfill'
    ), 10000),
    'lastRun', (
      select value
      from jobora.sync_state
      where key = 'freehire.lastRun'
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- Write one page: skip rows Headcount Labs already stored, cap the run,
-- then update the day or backfill counter in the same transaction.
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_freehire_write(
  p_rows jsonb,
  p_day text,
  p_daily_limit integer,
  p_mode text,
  p_budget integer,
  p_fetched_at text
)
returns jsonb
language plpgsql
security definer
set search_path = jobora, public
as $$
declare
  day_used int := 0;
  backfill_used int := 0;
  backfill_target int := 10000;
  remaining int := 0;
  candidates int := 0;
  inserted int := 0;
  state jsonb;
begin
  candidates := coalesce(jsonb_array_length(coalesce(p_rows, '[]'::jsonb)), 0);

  select jobora.try_jsonb(value) into state from jobora.sync_state where key = 'freehire.day';
  if state is not null and state->>'day' = p_day then
    day_used := coalesce((state->>'inserted')::int, 0);
  end if;

  select jobora.try_jsonb(value) into state from jobora.sync_state where key = 'freehire.backfill';
  if state is not null then
    backfill_used := coalesce((state->>'inserted')::int, 0);
    backfill_target := greatest(1, coalesce((state->>'target')::int, 10000));
  end if;

  if p_mode = 'backfill' then
    remaining := greatest(0, least(coalesce(p_budget, 1000), backfill_target - backfill_used));
  else
    remaining := greatest(0, least(
      coalesce(p_budget, 100),
      greatest(0, coalesce(p_daily_limit, 100) - day_used)
    ));
  end if;

  if candidates > 0 and remaining > 0 then
    with input as (
      select distinct on (job_id)
        job_id, title, employer, city, region, country,
        work_arrangement, employment_type, apply_url, posting_url,
        posted_at, first_seen_at, updated_at
      from jsonb_to_recordset(p_rows) as x(
        job_id text, title text, employer text, city text, region text, country text,
        work_arrangement text, employment_type text,
        apply_url text, posting_url text,
        posted_at text, first_seen_at text, updated_at text
      )
      where job_id is not null
      order by job_id
    ),
    fresh as (
      select * from input i
      where not exists (
        select 1
        from jobora.jobs j
        where j.source <> 'freehire'
          and jobora.normalize_label(j.employer) = jobora.normalize_label(i.employer)
          and jobora.normalize_label(j.title) = jobora.normalize_label(i.title)
      )
    ),
    ranked as (
      select *, row_number() over (order by posted_at desc nulls last, job_id) as rn
      from fresh
    ),
    limited as (
      select * from ranked where rn <= remaining
    ),
    -- One pass over the table, not one scan per candidate row.
    city_geo as (
      select
        lower(city) as city_key,
        upper(country) as country_key,
        round(avg(lat)::numeric, 5)::double precision as lat,
        round(avg(lng)::numeric, 5)::double precision as lng
      from jobora.jobs
      where lat is not null and lng is not null and city is not null and country is not null
      group by 1, 2
    ),
    country_geo as (
      select
        upper(country) as country_key,
        round(avg(lat)::numeric, 5)::double precision as lat,
        round(avg(lng)::numeric, 5)::double precision as lng
      from jobora.jobs
      where lat is not null and lng is not null and country is not null
      group by 1
    ),
    written as (
      insert into jobora.jobs (
        job_id, title, employer, city, region, country, lat, lng,
        work_arrangement, employment_type,
        apply_url, posting_url, currentness, stale,
        posted_at, first_seen_at, updated_at, fetched_at, source
      )
      select
        l.job_id,
        l.title,
        l.employer,
        l.city,
        null,
        upper(l.country),
        coalesce(cg.lat, kg.lat),
        coalesce(cg.lng, kg.lng),
        l.work_arrangement,
        l.employment_type,
        l.apply_url,
        l.posting_url,
        'current',
        false,
        jobora.try_timestamptz(l.posted_at),
        jobora.try_timestamptz(l.first_seen_at),
        jobora.try_timestamptz(l.updated_at),
        coalesce(jobora.try_timestamptz(p_fetched_at), now()),
        'freehire'
      from limited l
      left join city_geo cg
        on cg.city_key = lower(l.city)
       and cg.country_key = upper(l.country)
      left join country_geo kg
        on kg.country_key = upper(l.country)
      on conflict (job_id) do nothing
      returning 1
    )
    select count(*)::int into inserted from written;
  end if;

  if p_mode = 'backfill' then
    insert into jobora.sync_state (key, value, updated_at)
    values (
      'freehire.backfill',
      jsonb_build_object('inserted', backfill_used + inserted, 'target', backfill_target),
      now()
    )
    on conflict (key) do update
      set value = excluded.value, updated_at = excluded.updated_at;
  else
    insert into jobora.sync_state (key, value, updated_at)
    values (
      'freehire.day',
      jsonb_build_object('day', p_day, 'inserted', day_used + inserted),
      now()
    )
    on conflict (key) do update
      set value = excluded.value, updated_at = excluded.updated_at;
  end if;

  return jsonb_build_object(
    'inserted', inserted,
    'candidates', candidates,
    'skipped', greatest(0, candidates - inserted),
    'dayInserted', case when p_mode = 'backfill' then day_used else day_used + inserted end,
    'backfillInserted', case when p_mode = 'backfill' then backfill_used + inserted else backfill_used end,
    'backfillTarget', backfill_target,
    'dailyLimit', coalesce(p_daily_limit, 100)
  );
end;
$$;

alter function public.jobora_api_freehire_write(jsonb, text, integer, text, integer, text)
  set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- Overlap protection, the same short-lived claim the Headcount sync uses
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_freehire_lock(p_owner text, p_ttl_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = jobora, public
as $$
declare
  acquired boolean;
begin
  insert into jobora.sync_state (key, value, updated_at)
  values ('freehire.lock', coalesce(p_owner, 'unknown'), now())
  on conflict (key) do update
    set value = excluded.value,
        updated_at = excluded.updated_at
    where jobora.sync_state.updated_at
      < now() - make_interval(secs => greatest(30, coalesce(p_ttl_seconds, 900)))
  returning true into acquired;

  return coalesce(acquired, false);
end;
$$;

create or replace function public.jobora_api_freehire_unlock(p_owner text)
returns boolean
language plpgsql
security definer
set search_path = jobora, public
as $$
begin
  delete from jobora.sync_state
  where key = 'freehire.lock' and value = p_owner;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- One row per run, for `status` and for the dashboard's sync history
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_freehire_log(
  p_kind text,
  p_started text,
  p_records integer,
  p_inserted integer,
  p_skipped integer,
  p_reason text
)
returns boolean
language plpgsql
security definer
set search_path = jobora, public
as $$
begin
  insert into jobora.sync_runs
    (kind, started_at, finished_at, records, inserted, duplicates, expired_removed, stopped_reason)
  values (
    coalesce(p_kind, 'freehire-daily'),
    coalesce(jobora.try_timestamptz(p_started), now()),
    now(),
    coalesce(p_records, 0),
    coalesce(p_inserted, 0),
    coalesce(p_skipped, 0),
    0,
    p_reason
  )
  on conflict (kind, started_at) do nothing;

  insert into jobora.sync_state (key, value, updated_at)
  values (
    'freehire.lastRun',
    jsonb_build_object(
      'kind', coalesce(p_kind, 'freehire-daily'),
      'startedAt', p_started,
      'records', coalesce(p_records, 0),
      'inserted', coalesce(p_inserted, 0),
      'skipped', coalesce(p_skipped, 0),
      'reason', p_reason
    ),
    now()
  )
  on conflict (key) do update
    set value = excluded.value, updated_at = excluded.updated_at;

  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: the service key only
-- ---------------------------------------------------------------------------

revoke all on function public.jobora_api_freehire_read(text) from public, anon, authenticated;
revoke all on function public.jobora_api_freehire_write(jsonb, text, integer, text, integer, text) from public, anon, authenticated;
revoke all on function public.jobora_api_freehire_lock(text, integer) from public, anon, authenticated;
revoke all on function public.jobora_api_freehire_unlock(text) from public, anon, authenticated;
revoke all on function public.jobora_api_freehire_log(text, text, integer, integer, integer, text) from public, anon, authenticated;

grant execute on function public.jobora_api_freehire_read(text) to service_role;
grant execute on function public.jobora_api_freehire_write(jsonb, text, integer, text, integer, text) to service_role;
grant execute on function public.jobora_api_freehire_lock(text, integer) to service_role;
grant execute on function public.jobora_api_freehire_unlock(text) to service_role;
grant execute on function public.jobora_api_freehire_log(text, text, integer, integer, integer, text) to service_role;
