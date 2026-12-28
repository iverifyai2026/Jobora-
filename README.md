<p align="center"><img src="public/logo.svg" alt="Jobora logo" width="80" height="80"></p>
<h1 align="center">Jobora</h1>
<p align="center"><strong>Discover jobs around the world, one place at a time.</strong><br>Explore opportunities on a map, search by location, or browse them in a list.</p>
<p align="center"><a href="https://tryjobora.com/">Explore Jobora</a> · <a href="#getting-started">Get started</a> · <a href="#documentation">Documentation</a> · <a href="#project-structure">Project structure</a></p>
<p align="center">
<a href="https://react.dev/"><img src="https://img.shields.io/badge/React-18-087EA4?style=flat-square&amp;logo=react&amp;logoColor=white" alt="React 18"></a>
<a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&amp;logo=typescript&amp;logoColor=white" alt="TypeScript 5"></a>
<a href="https://vite.dev/"><img src="https://img.shields.io/badge/Vite-5-646CFF?style=flat-square&amp;logo=vite&amp;logoColor=white" alt="Vite 5"></a>
<a href="https://maplibre.org/"><img src="https://img.shields.io/badge/MapLibre-5-396CB2?style=flat-square&amp;logo=maplibre&amp;logoColor=white" alt="MapLibre GL 5"></a>
<a href="https://supabase.com/"><img src="https://img.shields.io/badge/Supabase-Auth%20%2B%20Postgres-168855?style=flat-square&amp;logo=supabase&amp;logoColor=white" alt="Supabase Auth and Postgres"></a>
<a href="https://workers.cloudflare.com/"><img src="https://img.shields.io/badge/Cloudflare-Workers-F38020?style=flat-square&amp;logo=cloudflare&amp;logoColor=white" alt="Cloudflare Workers"></a>
</p>

---

## Explore Jobora

Jobora brings job discovery to an interactive map. Search and filter listings, explore locations, or switch to list view. Listings without map coordinates remain available in the list.

- **Map and list:** Browse opportunities by location and move between map and list views.
- **Search and filters:** Narrow listings by role, country, work type and more.
- **Job data:** Ingest and maintain listings from Headcount Labs and freehire.
- **Accounts:** Sign in using Supabase Auth.

## Quick navigation

| Start here | Build and operate |
| --- | --- |
| [Getting started](#getting-started) | [Project structure](#project-structure) |
| [Technology stack](#technology-stack) | [Headcount Labs ingestion](#job-ingestion-headcount-labs) |
| [Accounts and sign-in](#accounts-and-sign-in) | [freehire ingestion](#job-ingestion-freehire) |
| [Reading the database](#reading-the-database) | [Pages and search indexing](#pages-and-search-indexing) |

## Technology stack

| Area | Technologies |
| --- | --- |
| Application | React, TypeScript and Vite |
| Maps | MapLibre GL |
| Data and authentication | SQLite, PostgreSQL, Supabase and Supabase Auth |
| Server and deployment | Node.js and Cloudflare Workers |
| Interface | Lucide React and Framer Motion |

## Getting started

**Prerequisites:** Node.js 24 and npm. Node 24 is used by the ingestion and local API scripts for native TypeScript and SQLite support.

```bash
git clone https://github.com/iverifyai2026/Jobora-.git
cd Jobora-
npm ci
```

Start the app with bundled demonstration data:

```bash
VITE_JOBORA_API_URL=demo npm run dev
```

Open **http://localhost:3000**. For Windows PowerShell, use `$env:VITE_JOBORA_API_URL="demo"; npm run dev` instead. For real job data, see [Reading the database](#reading-the-database). Ingestion and cloud deployment need additional configuration described below.

> **Security:** Keep API keys, database credentials and Supabase service-role keys out of the repository and browser. Use environment variables or a secret store.

## Project structure

| Path | Purpose |
| --- | --- |
| [`src/`](src/) | React application, map, pages and client utilities |
| [`api/`](api/) | Local job-reading API |
| [`ingest/`](ingest/) | Job ingestion and synchronization scripts |
| [`supabase/`](supabase/) | Database SQL and functions |
| [`worker/`](worker/) | Cloudflare Worker and page rendering |
| [`public/`](public/) | Static assets |

## Documentation

- [Headcount Labs ingestion](#job-ingestion-headcount-labs)
  - [Commands](#commands) · [Environment](#environment) · [Supabase](#cloud-copy-supabase) · [Cloudflare Worker](#cloudflare-worker-database-path)
- [freehire ingestion](#job-ingestion-freehire)
- [Accounts and sign-in](#accounts-and-sign-in)
- [Reading the database](#reading-the-database)
- [Pages and search indexing](#pages-and-search-indexing)

---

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
| `SUPABASE_DB_URL` | — | Postgres connection string for the Node `ingest`/`mirror` commands only. The Worker never reads it. |
| `SUPABASE_URL` | — | Worker: project URL, e.g. `https://<ref>.supabase.co`. |
| `SUPABASE_SERVICE_ROLE_KEY` | — | Worker: server-side Supabase key. Use `service_role` or a newer `sb_secret_…` key. Never ship it to the browser. |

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
to the schema. Only the Node mirror (direct Postgres) and the Worker's `security definer`
RPC functions read or write it.
- `status` compares the two copies and says when they are out of sync.

The connection string must be the **session pooler** URL (`aws-0-<region>.pooler.supabase.com`,
user `postgres.<ref>`): the direct `db.<ref>.supabase.co` host is IPv6-only and is not
reachable from an IPv4 network. Keep it in `SUPABASE_DB_URL` — `.env` (gitignored) or
Project settings → Secrets.

### Cloudflare Worker database path

The Worker talks to Supabase over HTTPS only, through PostgREST RPC. There is no
PostgreSQL client, no connection string, no Hyperdrive binding and no TLS exemption in
the Worker bundle — `pg` is only used by the local `ingest`/`mirror` commands. That also
sidesteps the private Supabase pooler CA that Workers cannot verify.

`supabase/rpc.sql` holds the SQL side. It adds (and nothing else — no table, row or
trigger is modified) these `security definer` functions in `public`, because `public` is
the schema PostgREST exposes:

| Function | Used by |
| --- | --- |
| `jobora_api_health()` | `GET /api/health` |
| `jobora_api_countries()` | name -> country-code lookup for the `country` filter |
| `jobora_api_jobs(p_filters jsonb, p_limit int)` | `GET /api/jobs` — filters, bbox, totals, pagination |
| `jobora_api_sync_read(p_month text)` | cursors and the month's spent records |
| `jobora_api_sync_lock(p_owner, p_ttl_seconds)` / `jobora_api_sync_unlock(p_owner)` | overlap protection |
| `jobora_api_sync_write(...)` | one changes page: upserts, tombstones/deletes, cursors, quota |
| `jobora_api_purge_expired()` | deletes rows explicitly marked `expired_at` |

- Every function is `security definer` with a fixed `search_path`, and only
  `service_role` may execute it; `public`, `anon` and `authenticated` are revoked. The job
  tables stay RLS-enabled and unreachable from the REST API.
- A sync page is one transaction, so rows, tombstones, cursors and quota accounting land
  together. The existing `before insert` trigger still drops tombstoned job ids, so a
  replayed page cannot resurrect an expired listing, and `on conflict (job_id)` keeps
  write deduplication in the database rather than in JavaScript.
- Overlap protection is a short-lived row in `sync_state` (no advisory sessions exist over
  REST); a claim left by a killed run expires after 10 minutes.
- Reads retry once on a transport error, timeout, 429 or 5xx. Writes never retry on their
  own: a timeout may mean the transaction committed, and replaying it could spend Headcount
  quota twice.

The Worker only requires `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Apply the SQL
once per project (dashboard SQL editor, or paste `supabase/rpc.sql`), then:

City positions: some feeds give a city but no latitude and longitude. `supabase/city-points.sql`
creates the table that holds the position of each city, and this one command fills it from the
free GeoNames city list (public data, credited on the map):

```bash
node ingest/cityPoints.ts
```

`jobora_api_jobs` then gives such a role the centre of its city and marks the row
`city-record`, so the map draws it where it is.

Then:

```bash
npx wrangler secret put SUPABASE_URL                 # https://<ref>.supabase.co
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY    # service_role or sb_secret_… key
npx wrangler secret put HEADCOUNTLABS_API_KEY
npx wrangler secret put JOBORA_SYNC_SECRET           # enables POST /api/sync
npx wrangler deploy
```

`SUPABASE_URL` must be `https://`. For local `wrangler dev`, put the same two values in
`.env.local` (gitignored) — never commit a service key, and never paste it into the
frontend: only the Worker reads it. If a sync started by hand needs a smaller run, add
`?records=<n>`; the scheduled Cron job (`0 */6 * * *`) needs no token.

### A note on coordinates

Headcount Labs publishes no job-level coordinates: only some postings carry their own
`latitude`/`longitude`. Rows without them are stored with `lat`/`lng` set to `NULL` and
are reported by the map as awaiting coordinates instead of being placed at a guess.

## Job ingestion (freehire)

freehire (https://freehire.me) is the second feed. It fills the map with the
roles Headcount Labs does not have, in this priority order:

1. remote roles at startups,
2. every other remote role,
3. startups that are not remote.

Newest first inside each group, worldwide. A row is stored as
`freehire:<public_slug>`, and only when the same employer and title is not
already stored from Headcount Labs, so it never duplicates the main feed.

| Budget | Limit |
| --- | --- |
| First load | 10,000 jobs, once |
| Every later UTC day | 100 jobs |

The Worker's cron checks the day's counter and stops at 100. The first load is
a separate local command, because 10,000 rows need more requests than one Worker
invocation can make:

```bash
npm run freehire -- backfill --target=10000   # first load, resumable
npm run freehire -- daily                     # top up the day's 100
npm run freehire -- close                     # delist the postings that closed
npm run freehire -- status                    # counters and the last run
```

### Closed jobs leave the map

The freehire search returns open postings only, so a listing that closes
stops appearing. `close` makes the stored copy follow: it reads
`GET /jobs/changes` from the cursor in `jobora.sync_state` (`freehire.changes`),
and `jobora_api_freehire_close` deletes the closed rows, writes a tombstone so
a replay cannot restore them, and moves the cursor in one transaction. A posting
that reopens clears its tombstone, so the daily run can store it again. The
Worker runs this on every cron tick, next to the daily 100.

### Headcount Labs cannot add a freehire job twice

The rule works in both directions. The freehire write function skips a job that
Headcount Labs already stored, and a `before insert` trigger on `jobora.jobs`
drops a Headcount row whose normalized employer and title already exist from
freehire. The pair can therefore never show twice on the map.

`backfill` is resumable: if it stops at the page cap, run it again. The
counters live in `jobora.sync_state` (`freehire.day`, `freehire.backfill`), so
a repeated run cannot overspend either budget.

freehire publishes no coordinates. A new row takes the average position of the
rows already stored in the same city and country, or in the same country when
it names no city (most remote roles). The map therefore places it by a real
place and never by a guess. A row whose country has no stored position stays
unmapped, like the Headcount rows without a posting position.

Apply `supabase/freehire.sql` and then `supabase/freehire-lifecycle.sql` once
(SQL editor or migration tool). The first adds the `source` column, the
employer+title index and the five `jobora_api_freehire_*` functions; the second
adds the close function, the change cursor read and the duplicate trigger. Then
add the key to the Worker:

```bash
npx wrangler secret put FREEHIRE_API_KEY
```

## Accounts and sign-in

The browser talks to Supabase Auth directly, with the project's
**publishable** key only (`src/lib/supabase.ts`). The service key never leaves
the Worker, and the `jobora` schema stays closed to the browser: accounts live in
Supabase's own `auth` schema, so no table or policy had to change.

| Route | Purpose |
| --- | --- |
| `/signup` | Create an account with email and password |
| `/login` | Sign in, forgot-password link |
| `/forgot-password` | Request a reset link |
| `/reset-password` | Set a new password from the emailed link |
| `/auth/callback` | Landing point for confirmation links |
| `/onboarding` | Signed-in entry point; holds the job the visitor tried to unlock |

Email and password need no extra setup: the project requires email confirmation
(`mailer_autoconfirm` off), and Supabase sends the message.

The project URL and publishable key are committed because they are public by
design; `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` override them for
a different project. `/api/jobs` still needs no account.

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
| `GET /jobs?list=true&limit=` | Newest matches anywhere, with or without coordinates (`limit` ≤ 300) |

`/jobs` also accepts `q`, `country`, `role`, `workType`, `employmentType` and
`hiringNow=true`. It returns `{ jobs, total, unresolvedCount }`, where `total` counts every
match for the filters (inside or outside the viewport) and `unresolvedCount` counts matches
with no coordinates.

The list view on the map asks with `list=true`: the globe can only draw a role that has
coordinates, so the list takes every match and shows the unmapped ones too. The Worker
answers it with `jobora_api_job_list`, which `supabase/jobs-list.sql` creates.

The dev server proxies `/api` to it, so `npm run dev` + `npm run api` shows live jobs with
no configuration. `VITE_JOBORA_API_URL` overrides the target (set it to `demo` to run on
the bundled demonstration data), and `JOBORA_API_TARGET` moves the proxy.

Notes on the data: Headcount Labs publishes no industry, funding or accelerator fields, so
those filters correctly return nothing. Role and employment type are derived from the
listing's own title and employer-supplied type; a listing that matches no family keeps a
null role rather than a guessed one. Country codes are expanded to English names with
`Intl.DisplayNames`.

## Pages and search indexing

Every public page has its own address, title, description and page text, so a
search engine can index it on its own:

| Address | Page |
| --- | --- |
| `/home` | The job map. The root `/` shows the same page. |
| `/lists` | The map with the job list open |
| `/howitworks` | How it works |
| `/aboutus` | About us |
| `/blog` | Blog |
| `/pricing` | Pricing |
| `/privacy` | Privacy policy |
| `/terms` | Terms of service |
| `/jobs/<city>` | One page per city: `/jobs/london`, `/jobs/berlin`, … |
| `/blog/<id>` | One page per published blog post |

`src/lib/seoPages.ts` holds the copy for these pages. The client renders it, and
`worker/pages.ts` puts the same words into the built `index.html` for each
address, with a canonical link, Open Graph tags, JSON-LD and the page text
inside `#root`. React replaces that text when the app mounts, so a visitor sees
the app and a crawler sees the page.

`src/lib/cityPages.ts` builds the city pages from `src/data/cities.ts`, so every
city the map knows has a page. The Worker (`worker/cityPage.ts`) asks the read
API for the roles pinned in the city and writes them into the page as text.
`worker/blogPage.ts` reads one published post from the `articles` table and
writes the post into its own page. The sitemap lists the fixed pages, every city
page and every published post.

`/robots.txt` and `/sitemap.xml` come from the Worker too. The pages behind an
account (`/dashboard`, `/admin`, `/login`, `/signup`) answer with
`x-robots-tag: noindex`. An unknown address answers with a real 404, so it is
not indexed as a second copy of the map. Old addresses (`/about`,
`/how-it-works`, `/map`, `/list`) redirect with a 301 to the page that replaced
them. `SITE_ORIGIN` in `src/lib/seoPages.ts` is the one host in these links.
