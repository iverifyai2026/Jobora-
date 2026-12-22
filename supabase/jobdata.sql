-- Jobora: the jobdata (jobdataapi.com) source.
--
-- jobdata is the third job feed. It fills the board with up to 100,000 of the
-- newest roles: salary-bearing jobs first, then remote jobs, then the rest.
-- A row is stored as `jobdata:<id>`, and a job already stored from another feed
-- with the same normalized employer and title is never stored a second time.
--
-- Additive and idempotent. Apply once with the Supabase SQL editor, or with
-- psql / the pg client. Re-running is safe.

-- ---------------------------------------------------------------------------
-- Read: counters, target and the number of stored jobdata rows
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_jobdata_read(p_day text)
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
      where key = 'jobdata.day' and jobora.try_jsonb(value)->>'day' = p_day
    ), 0),
    'backfillInserted', coalesce((
      select (jobora.try_jsonb(value)->>'inserted')::int
      from jobora.sync_state
      where key = 'jobdata.backfill'
    ), 0),
    'backfillTarget', coalesce((
      select (jobora.try_jsonb(value)->>'target')::int
      from jobora.sync_state
      where key = 'jobdata.backfill'
    ), 100000),
    'totalStored', (
      select count(*)::int from jobora.jobs where source = 'jobdata'
    ),
    'lastRun', (
      select value
      from jobora.sync_state
      where key = 'jobdata.lastRun'
    )
  );
$$;

-- ---------------------------------------------------------------------------
-- Write one page: skip duplicates from any feed, cap the run, store the rows
-- with the same city/country position rule freehire uses, then update the
-- counter in the same transaction.
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_jobdata_write(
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
  backfill_target int := 100000;
  remaining int := 0;
  candidates int := 0;
  inserted int := 0;
  state jsonb;
begin
  candidates := coalesce(jsonb_array_length(coalesce(p_rows, '[]'::jsonb)), 0);

  select jobora.try_jsonb(value) into state from jobora.sync_state where key = 'jobdata.day';
  if state is not null and state->>'day' = p_day then
    day_used := coalesce((state->>'inserted')::int, 0);
  end if;

  select jobora.try_jsonb(value) into state from jobora.sync_state where key = 'jobdata.backfill';
  if state is not null then
    backfill_used := coalesce((state->>'inserted')::int, 0);
    backfill_target := greatest(1, coalesce((state->>'target')::int, 100000));
  end if;

  if p_mode = 'backfill' then
    remaining := greatest(0, least(coalesce(p_budget, 1000), backfill_target - backfill_used));
  else
    remaining := greatest(0, least(
      coalesce(p_budget, 500),
      greatest(0, coalesce(p_daily_limit, 500) - day_used)
    ));
  end if;

  if candidates > 0 and remaining > 0 then
    with input as (
      select distinct on (job_id)
        job_id, title, employer, city, country,
        work_arrangement, employment_type,
        pay_min, pay_max, pay_currency, pay_interval,
        apply_url, posting_url,
        posted_at, first_seen_at, updated_at
      from jsonb_to_recordset(p_rows) as x(
        job_id text, title text, employer text, city text, country text,
        work_arrangement text, employment_type text,
        pay_min double precision, pay_max double precision,
        pay_currency text, pay_interval text,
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
        where jobora.normalize_label(j.employer) = jobora.normalize_label(i.employer)
          and jobora.normalize_label(j.title) = jobora.normalize_label(i.title)
      )
    ),
    deduped as (
      select distinct on (jobora.normalize_label(employer), jobora.normalize_label(title)) *
      from fresh
      order by
        jobora.normalize_label(employer),
        jobora.normalize_label(title),
        posted_at desc nulls last,
        job_id
    ),
    ranked as (
      select *, row_number() over (order by posted_at desc nulls last, job_id) as rn
      from deduped
    ),
    limited as (
      select * from ranked where rn <= remaining
    ),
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
        pay_min, pay_max, pay_currency, pay_interval,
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
        l.pay_min,
        l.pay_max,
        l.pay_currency,
        l.pay_interval,
        l.apply_url,
        l.posting_url,
        'current',
        false,
        jobora.try_timestamptz(l.posted_at),
        coalesce(jobora.try_timestamptz(l.first_seen_at), now()),
        coalesce(jobora.try_timestamptz(l.updated_at), jobora.try_timestamptz(l.posted_at)),
        coalesce(jobora.try_timestamptz(p_fetched_at), now()),
        'jobdata'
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
      'jobdata.backfill',
      jsonb_build_object('inserted', backfill_used + inserted, 'target', backfill_target),
      now()
    )
    on conflict (key) do update
      set value = excluded.value, updated_at = excluded.updated_at;
  else
    insert into jobora.sync_state (key, value, updated_at)
    values (
      'jobdata.day',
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
    'dailyLimit', coalesce(p_daily_limit, 500)
  );
end;
$$;

alter function public.jobora_api_jobdata_write(jsonb, text, integer, text, integer, text)
  set statement_timeout = '60s';

-- ---------------------------------------------------------------------------
-- Overlap protection
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_jobdata_lock(p_owner text, p_ttl_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = jobora, public
as $$
declare
  acquired boolean;
begin
  insert into jobora.sync_state (key, value, updated_at)
  values ('jobdata.lock', coalesce(p_owner, 'unknown'), now())
  on conflict (key) do update
    set value = excluded.value,
        updated_at = excluded.updated_at
    where jobora.sync_state.updated_at
      < now() - make_interval(secs => greatest(30, coalesce(p_ttl_seconds, 900)))
  returning true into acquired;

  return coalesce(acquired, false);
end;
$$;

create or replace function public.jobora_api_jobdata_unlock(p_owner text)
returns boolean
language plpgsql
security definer
set search_path = jobora, public
as $$
begin
  delete from jobora.sync_state
  where key = 'jobdata.lock' and value = p_owner;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- One row per run, for status and sync history
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_jobdata_log(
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
    coalesce(p_kind, 'jobdata-daily'),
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
    'jobdata.lastRun',
    jsonb_build_object(
      'kind', coalesce(p_kind, 'jobdata-daily'),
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
-- Dedupe in both directions: Headcount Labs and freehire may not add a job
-- that another feed already has with the same employer and title.
-- ---------------------------------------------------------------------------

create or replace function jobora.skip_headcount_duplicate_of_freehire()
returns trigger
language plpgsql
as $$
begin
  if new.source is distinct from 'freehire' and exists (
    select 1
    from jobora.jobs j
    where j.source = 'freehire'
      and j.job_id <> new.job_id
      and jobora.normalize_label(j.employer) = jobora.normalize_label(new.employer)
      and jobora.normalize_label(j.title) = jobora.normalize_label(new.title)
  ) then
    return null;
  end if;

  if new.source is distinct from 'jobdata' and exists (
    select 1
    from jobora.jobs j
    where j.source = 'jobdata'
      and j.job_id <> new.job_id
      and jobora.normalize_label(j.employer) = jobora.normalize_label(new.employer)
      and jobora.normalize_label(j.title) = jobora.normalize_label(new.title)
  ) then
    return null;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: the service key only
-- ---------------------------------------------------------------------------

revoke all on function public.jobora_api_jobdata_read(text) from public, anon, authenticated;
revoke all on function public.jobora_api_jobdata_write(jsonb, text, integer, text, integer, text) from public, anon, authenticated;
revoke all on function public.jobora_api_jobdata_lock(text, integer) from public, anon, authenticated;
revoke all on function public.jobora_api_jobdata_unlock(text) from public, anon, authenticated;
revoke all on function public.jobora_api_jobdata_log(text, text, integer, integer, integer, text) from public, anon, authenticated;

grant execute on function public.jobora_api_jobdata_read(text) to service_role;
grant execute on function public.jobora_api_jobdata_write(jsonb, text, integer, text, integer, text) to service_role;
grant execute on function public.jobora_api_jobdata_lock(text, integer) to service_role;
grant execute on function public.jobora_api_jobdata_unlock(text) to service_role;
grant execute on function public.jobora_api_jobdata_log(text, text, integer, integer, integer, text) to service_role;
