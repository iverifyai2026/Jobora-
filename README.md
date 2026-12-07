# Jobora-
AI job platform 

## Job ingestion (Headcount Labs)

`ingest/` pulls jobs from the Headcount Labs Jobs API into a local SQLite file
(`data/jobora.db`). It uses the built-in `node:sqlite` and native TypeScript support in
Node 24; the only package it adds is `pg`, so the data can also live in Supabase Postgres
instead of only on one machine.

### The plan it enforces

| Budget | Limit |
| --- | --- |
| Monthly allowance | 100,000 returned records (1 per job or change event) |
| Initial backfill | 50,000 new jobs, once |
| Every later run | at most 20,000 records per week |

- The backfill only requests `currentness=current`, so **expired jobs are never fetched**.
- Every job is stored once. Known jobs are skipped, and the incremental sync reads the
  changes feed with `types=created,expired`, which never returns the body of a job that
  is already stored.
- An `expired` event deletes the job and leaves a tombstone, so it can never be written
  back by a later page or run.
- `purge` deletes anything that is not current; it also runs at the end of every weekly sync.
- Spend is tracked per UTC month in a `quota_ledger` table and reconciled with the API's
  own `X-Data-Records-*` headers, which can only lower the budget, never raise it.
- The backfill keeps one weekly run (20,000 records) in reserve, so `50,000 + weekly`
  cannot overshoot the monthly allowance.
- A page is processed in full once it has been paid for, so a run can store up to 249
  jobs (or 999 events) past its target. Nothing already paid for is discarded.

### Commands

```bash
npm run ingest -- backfill   # first run: up to 50,000 new jobs
npm run ingest -- weekly     # created + expired since the last run
npm run ingest -- purge      # remove anything no longer current
npm run ingest -- mirror     # copy the local database to Supabase
npm run ingest -- status     # stored rows, budget, recent runs
```

`weekly` refuses to run twice within seven days; pass `--force` to override.

### Scheduling the weekly sync

```cron
0 5 * * 1 cd /path/to/jobora && node ingest/cli.ts weekly >> /var/log/jobora-ingest.log 2>&1
```

The CLI reads `.env` when it exists, so the key can live there (it is gitignored) or in
the environment the scheduler provides.

### Environment

| Variable | Default | Notes |
| --- | --- | --- |
| `HEADCOUNTLABS_API_KEY` | — | Required for `backfill` and `weekly`. Keep it in a secret store, never in the repo. |
| `HEADCOUNTLABS_BASE_URL` | `https://api.headcountlabs.com` | |
| `JOBORA_DB_PATH` | `data/jobora.db` | |
| `JOBORA_MONTHLY_RECORDS` | `100000` | |
| `JOBORA_BACKFILL_TARGET` | `50000` | |
| `JOBORA_WEEKLY_TARGET` | `20000` | |
| `JOBORA_REQUEST_INTERVAL_MS` | `1100` | A free key allows one request per second. |
| `SUPABASE_DB_URL` | — | Postgres connection string; enables the Supabase mirror. |

### Cloud copy (Supabase)

Project `jobora` (`aemgiozizhxyqhqilwkb`, `eu-central-1`) holds a second copy of the same
data in schema `jobora`: `jobs`, `expired_jobs`, `quota_ledger`, `sync_state` and
`sync_runs`.

- `backfill` and `weekly` mirror every write as it happens — the queue is flushed after
each page, before the next page is paid for.
- `mirror` copies the whole local database. It is idempotent, and it is the repair step
after an interrupted run.
- The rules are enforced by the cloud store, not only by the client: a `before insert`
trigger drops any job id that is tombstoned, and expiry records the tombstone and deletes
the row in one transaction. A replayed page therefore cannot resurrect an expired job or
store a duplicate.
- The trailing `payload` JSON of the local file is not copied (nothing reads it), which
keeps the copy small; every column the read API serves is there.
- RLS is enabled on every table with no policies, and `anon`/`authenticated` have no access
to the schema. Only a direct Postgres connection reads or writes it.
- `status` compares the two copies and says when they are out of sync.

The connection string must be the **session pooler** URL (`aws-0-<region>.pooler.supabase.com`,
user `postgres.<ref>`): the direct `db.<ref>.supabase.co` host is IPv6-only and is not
reachable from an IPv4 network. Keep it in `SUPABASE_DB_URL` — `.env` (gitignored) or
Project settings → Secrets.

### A note on coordinates

Headcount Labs publishes no job-level coordinates: only some postings carry their own
`latitude`/`longitude`. Rows without them are stored with `lat`/`lng` set to `NULL` and
are reported by the map as awaiting coordinates instead of being placed at a guess.

## Reading the database

`api/server.ts` is a dependency-free HTTP service (Node's `http` and `node:sqlite`) that
reads `data/jobora.db` and answers the map's viewport queries.

```bash
npm run api     # http://0.0.0.0:8787
```

| Endpoint | Purpose |
| --- | --- |
| `GET /health` | Stored jobs, how many have coordinates, database path |
| `GET /jobs?bbox=w,s,e,n&zoom=&limit=` | Jobs inside the viewport (`limit` ≤ 5000, default 2500) |

`/jobs` also accepts `q`, `country`, `role`, `workType`, `employmentType` and
`hiringNow=true`. It returns `{ jobs, total, unresolvedCount }`, where `total` counts every
match for the filters (inside or outside the viewport) and `unresolvedCount` counts matches
with no coordinates.

The dev server proxies `/api` to it, so `npm run dev` + `npm run api` shows live jobs with
no configuration. `VITE_JOBORA_API_URL` overrides the target (set it to `demo` to run on
the bundled demonstration data), and `JOBORA_API_TARGET` moves the proxy.

Notes on the data: Headcount Labs publishes no industry, funding or accelerator fields, so
those filters correctly return nothing. Role and employment type are derived from the
listing's own title and employer-supplied type; a listing that matches no family keeps a
null role rather than a guessed one. Country codes are expanded to English names with
`Intl.DisplayNames`.
