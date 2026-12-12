-- Jobora: the freehire lifecycle.
--
-- Two rules live here:
--   1. A freehire posting that closes leaves the map. The Worker follows the
--      freehire change feed (GET /jobs/changes) and passes the closed slugs to
--      `jobora_api_freehire_close`, which deletes the row, keeps a tombstone so
--      a replay cannot write it back, and stores the feed cursor.
--   2. Headcount Labs may not add a job freehire already has. A `before insert`
--      trigger drops a row whose normalized employer and title already exist
--      from freehire.
--
-- Additive and idempotent. Apply after `supabase/freehire.sql`.

-- ---------------------------------------------------------------------------
-- 1. A closed freehire posting leaves the map
-- ---------------------------------------------------------------------------

create or replace function public.jobora_api_freehire_changes_read()
returns jsonb
language sql
stable
security definer
set search_path = jobora, public
as $$
  select coalesce(
    (select jobora.try_jsonb(value) from jobora.sync_state where key = 'freehire.changes'),
    '{}'::jsonb
  ) || jsonb_build_object(
    -- The oldest freehire row is when this mirror started. A first walk of the
    -- change feed starts there, so it never replays changes older than the copy.
    'mirrorSince', (
      select to_char(min(fetched_at) at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      from jobora.jobs
      where source = 'freehire'
    )
  );
$$;

-- Deletes the closed rows, tombstones them, clears the tombstone of a posting
-- that reopened, and moves the cursor in one transaction.
create or replace function public.jobora_api_freehire_close(
  p_closed_ids text[],
  p_reopened_ids text[],
  p_closed_at text,
  p_cursor text
)
returns jsonb
language plpgsql
security definer
set search_path = jobora, public
as $$
declare
  removed int := 0;
  tombstones int := 0;
  reopened int := 0;
begin
  if coalesce(array_length(p_closed_ids, 1), 0) > 0 then
    with gone as (
      delete from jobora.jobs
      where source = 'freehire'
        and job_id = any(p_closed_ids)
      returning job_id
    ),
    stones as (
      insert into jobora.expired_jobs (job_id, expired_at)
      select job_id, coalesce(jobora.try_timestamptz(p_closed_at), now())
      from gone
      on conflict (job_id) do update set expired_at = excluded.expired_at
      returning 1
    )
    select
      (select count(*) from gone),
      (select count(*) from stones)
    into removed, tombstones;
  end if;

  if coalesce(array_length(p_reopened_ids, 1), 0) > 0 then
    with cleared as (
      delete from jobora.expired_jobs
      where job_id = any(p_reopened_ids)
      returning 1
    )
    select count(*) into reopened from cleared;
  end if;

  if p_cursor is not null and p_cursor <> '' then
    insert into jobora.sync_state (key, value, updated_at)
    values (
      'freehire.changes',
      jsonb_build_object(
        'cursor', p_cursor,
        'closed', removed,
        'reopened', reopened,
        'movedAt', now()
      ),
      now()
    )
    on conflict (key) do update
      set value = excluded.value, updated_at = excluded.updated_at;
  end if;

  return jsonb_build_object(
    'removed', removed,
    'tombstoned', tombstones,
    'reopened', reopened,
    'cursor', p_cursor
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Headcount Labs may not add a job freehire already has
-- ---------------------------------------------------------------------------

create or replace function jobora.skip_headcount_duplicate_of_freehire()
returns trigger
language plpgsql
as $$
begin
  -- A freehire row is always accepted; only the other feed is checked.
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
  return new;
end;
$$;

drop trigger if exists jobora_jobs_skip_headcount_duplicate on jobora.jobs;
create trigger jobora_jobs_skip_headcount_duplicate
  before insert on jobora.jobs
  for each row execute function jobora.skip_headcount_duplicate_of_freehire();

-- ---------------------------------------------------------------------------
-- Grants: the service key only
-- ---------------------------------------------------------------------------

revoke all on function public.jobora_api_freehire_changes_read() from public, anon, authenticated;
revoke all on function public.jobora_api_freehire_close(text[], text[], text, text)
  from public, anon, authenticated;

grant execute on function public.jobora_api_freehire_changes_read() to service_role;
grant execute on function public.jobora_api_freehire_close(text[], text[], text, text) to service_role;
