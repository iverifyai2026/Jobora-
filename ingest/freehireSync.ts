/**
 * The freehire collection plan.
 *
 * freehire (https://freehire.me) is the second job feed. This module has no
 * imports on purpose: the Cloudflare Worker and the local Node runner execute
 * the same plan, only the database writer differs.
 *
 * Priority
 *   1. remote roles at startups,
 *   2. every other remote role,
 *   3. startups that are not remote.
 * Newest first inside each group (`sort=posted_at&order=desc`).
 *
 * Budget
 *   - The first load stores FREEHIRE_BACKFILL_TARGET jobs (10,000).
 *   - After that, at most FREEHIRE_DAILY_LIMIT jobs (100) per UTC day.
 *   - A row whose employer and title already exist from another feed is
 *     skipped, so the daily 100 are jobs Headcount Labs has not brought.
 */

export const FREEHIRE_BASE_URL = 'https://freehire.me/api/v1'
export const FREEHIRE_DAILY_LIMIT = 100
export const FREEHIRE_BACKFILL_TARGET = 10_000
/** freehire refuses `offset + limit` above this, so it bounds one pass. */
export const FREEHIRE_DEEP_PAGE_LIMIT = 10_000
export const FREEHIRE_PAGE_SIZE = 100
/** The change feed pages at 100 changes; one run reads at most this many pages. */
export const FREEHIRE_CHANGES_PAGE_SIZE = 100
// freehire records about 10,000 changes an hour (most of them reopenings), so
// one cron tick must be able to read about a day of them to stay caught up.
export const FREEHIRE_CLOSE_MAX_PAGES = 900
// 4 requests a second, under the feed's 300-a-minute limit.
export const FREEHIRE_CLOSE_INTERVAL_MS = 250
/** How far back a first change-feed read starts when no cursor is stored. */
export const FREEHIRE_CHANGE_SEED_HOURS = 24

export type FreehireTier = { name: string; query: string }

/**
 * The three priority groups. `company_type=startup` is freehire's own marker
 * for a startup; no geography filter is used because the group is worldwide.
 */
export const FREEHIRE_TIERS: FreehireTier[] = [
  { name: 'remote-startup', query: 'work_mode=remote&company_type=startup' },
  { name: 'remote', query: 'work_mode=remote' },
  { name: 'startup', query: 'company_type=startup' },
]

export type FreehireJob = {
  public_slug?: string | null
  title?: string | null
  company?: string | null
  company_slug?: string | null
  url?: string | null
  apply_url?: string | null
  work_mode?: string | null
  countries?: string[] | null
  cities?: string[] | null
  regions?: string[] | null
  category?: string | null
  posted_at?: string | null
  created_at?: string | null
  updated_at?: string | null
  closed_at?: string | null
}

export type FreehireRow = {
  job_id: string
  title: string | null
  employer: string | null
  city: string | null
  region: string | null
  country: string | null
  work_arrangement: string | null
  employment_type: string | null
  apply_url: string | null
  posting_url: string | null
  posted_at: string | null
  first_seen_at: string | null
  updated_at: string | null
}

export type FreehirePage = {
  jobs: FreehireJob[]
  total: number
}

export type FreehireState = {
  dayInserted: number
  backfillInserted: number
  backfillTarget: number
}

export type FreehireWriteInput = {
  mode: FreehireMode
  day: string
  dailyLimit: number
  budget: number
  fetchedAt: string
}

export type FreehireWriteResult = {
  inserted: number
  candidates: number
  skipped: number
  dayInserted: number
  backfillInserted: number
}

export type FreehireRunLog = {
  kind: string
  startedAt: string
  records: number
  inserted: number
  skipped: number
  reason: string
}

export type FreehireStore = {
  read(day: string): Promise<FreehireState>
  write(rows: FreehireRow[], input: FreehireWriteInput): Promise<FreehireWriteResult>
  log(run: FreehireRunLog): Promise<unknown>
  lock(owner: string): Promise<boolean>
  unlock(owner: string): Promise<unknown>
}

export type FreehireMode = 'daily' | 'backfill'

/** One transition of a posting, as freehire's change feed reports it. */
export type FreehireChange = {
  public_slug?: string | null
  seq?: number | null
  kind?: string | null
  at?: string | null
  closed_reason?: string | null
}

export type FreehireChangesPage = {
  changes: FreehireChange[]
  nextCursor: string | null
  hasMore: boolean
  availableSince: string | null
}

export type FreehireChangeCursor = {
  cursor: string | null
  since: string | null
  /** When the oldest stored freehire row was fetched: the start of the copy. */
  mirrorSince: string | null
}

export type FreehireCloseInput = {
  closedIds: string[]
  reopenedIds: string[]
  closedAt: string
  cursor: string
}

export type FreehireCloseResult = {
  removed: number
  reopened: number
  cursor: string | null
}

/** The writer the close run needs: a stored cursor and one close call. */
export type FreehireLifecycleStore = {
  readCursor(): Promise<FreehireChangeCursor>
  close(input: FreehireCloseInput): Promise<FreehireCloseResult>
  log(run: FreehireRunLog): Promise<unknown>
}

export type FreehireCloseReport = {
  pages: number
  changes: number
  closed: number
  reopened: number
  removed: number
  stoppedReason: string
  cursor: string | null
}

export type FreehireReport = {
  mode: FreehireMode
  day: string
  inserted: number
  skipped: number
  records: number
  pages: number
  dayInserted: number
  backfillInserted: number
  backfillTarget: number
  stoppedReason: string
}

const DEFAULT_INTERVAL_MS = 700
const MAX_RETRIES = 3

/**
 * The map presents English listings only (see src/lib/language.ts). A listing
 * whose title, employer or place is written in another script is not stored,
 * so the daily 100 are roles the map can actually show.
 */
const NON_LATIN_SCRIPT =
  /[\u0370-\u03FF\u0400-\u052F\u0590-\u05FF\u0600-\u06FF\u0900-\u097F\u0E00-\u0E7F\u1100-\u11FF\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF\uAC00-\uD7AF\uFF00-\uFFEF]/

function latinOrEmpty(value: string | null): boolean {
  return value === null || !NON_LATIN_SCRIPT.test(value)
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function clean(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const text = value.trim()
  return text ? text : null
}

function workArrangement(mode: unknown): string | null {
  const value = clean(mode)?.toLowerCase() ?? ''
  if (value === 'remote') return 'remote'
  if (value === 'hybrid') return 'hybrid'
  if (value === 'onsite' || value === 'on-site') return 'onsite'
  return null
}

/**
 * Map one freehire job to a database row. Coordinates are not set: freehire
 * publishes a city, not a position, and the database fills them from the rows
 * it already holds in that city.
 */
export function normalizeFreehireJob(job: FreehireJob): FreehireRow | null {
  const slug = clean(job.public_slug)
  if (!slug) return null
  // A closed posting never enters the map. `closed_at` is null for open jobs.
  if (clean(job.closed_at)) return null

  const cities = Array.isArray(job.cities) ? job.cities : []
  const countries = Array.isArray(job.countries) ? job.countries : []
  const city = clean(cities[0])
  const country = clean(countries[0])?.toUpperCase() ?? null
  const applyUrl = clean(job.url) ?? clean(job.apply_url)
  const title = clean(job.title)
  const employer = clean(job.company)

  if (!latinOrEmpty(title) || !latinOrEmpty(employer) || !latinOrEmpty(city) || !latinOrEmpty(country)) {
    return null
  }

  return {
    job_id: `freehire:${slug}`,
    title,
    employer,
    city,
    region: null,
    country,
    work_arrangement: workArrangement(job.work_mode),
    employment_type: null,
    apply_url: applyUrl,
    posting_url: `https://freehire.me/jobs/${encodeURIComponent(slug)}`,
    posted_at: clean(job.posted_at),
    first_seen_at: clean(job.created_at),
    updated_at: clean(job.updated_at),
  }
}

/** One search page, newest first. Retries on a rate limit or a transient error. */
export async function fetchFreehirePage(options: {
  apiKey: string
  tier: FreehireTier
  offset: number
  limit?: number
  sort?: 'posted_at' | 'created_at'
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}): Promise<FreehirePage> {
  const limit = options.limit ?? FREEHIRE_PAGE_SIZE
  const wait = options.sleep ?? sleep
  const doFetch = options.fetchImpl ?? fetch
  const url = new URL(`${FREEHIRE_BASE_URL}/jobs/search`)
  for (const [key, value] of new URLSearchParams(options.tier.query)) {
    url.searchParams.set(key, value)
  }
  // Newest opportunity date for the first load; newest in the freehire
  // catalogue for the daily run, which is what "new" means for a mirror.
  url.searchParams.set('sort', options.sort ?? 'posted_at')
  url.searchParams.set('order', 'desc')
  url.searchParams.set('limit', String(limit))
  url.searchParams.set('offset', String(options.offset))

  let lastError: unknown = null
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    if (attempt > 0) await wait(1_500 * attempt)

    let response: Response
    try {
      response = await doFetch(url, {
        headers: {
          authorization: `Bearer ${options.apiKey}`,
          accept: 'application/json',
        },
      })
    } catch (error) {
      lastError = error
      continue
    }

    if (response.ok) {
      const body = (await response.json()) as {
        data?: FreehireJob[]
        meta?: { total?: number; ignored_params?: unknown }
      }
      if (Array.isArray(body.meta?.ignored_params) && body.meta.ignored_params.length > 0) {
        throw new Error(
          `freehire ignored a filter on ${options.tier.name}: ${JSON.stringify(body.meta.ignored_params).slice(0, 200)}`,
        )
      }
      return {
        jobs: Array.isArray(body.data) ? body.data : [],
        total: Number(body.meta?.total ?? 0),
      }
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error('The freehire API key was rejected. Check the FREEHIRE_API_KEY secret.')
    }

    if (response.status === 429 || response.status === 503 || response.status === 504) {
      const retryAfter = Number(response.headers.get('retry-after') ?? '0')
      lastError = new Error(`freehire answered ${response.status}`)
      if (Number.isFinite(retryAfter) && retryAfter > 0) await wait(retryAfter * 1_000)
      continue
    }

    const text = (await response.text().catch(() => '')).slice(0, 200)
    throw new Error(`freehire request failed: ${response.status} ${text}`)
  }

  if (lastError instanceof Error) throw lastError
  throw new Error('freehire request failed')
}

/**
 * Run the plan against one store. The caller supplies the writer, so the Worker
 * uses its RPC layer and the local runner uses the same functions over HTTPS.
 */
export async function runFreehirePlan(options: {
  apiKey: string
  mode: FreehireMode
  store: FreehireStore
  budget?: number
  maxPages?: number
  now?: Date
  intervalMs?: number
  sleep?: (ms: number) => Promise<void>
}): Promise<FreehireReport> {
  const now = options.now ?? new Date()
  const day = now.toISOString().slice(0, 10)
  const fetchedAt = now.toISOString()
  const wait = options.sleep ?? sleep
  const interval = options.intervalMs ?? DEFAULT_INTERVAL_MS
  const mode = options.mode

  const report: FreehireReport = {
    mode,
    day,
    inserted: 0,
    skipped: 0,
    records: 0,
    pages: 0,
    dayInserted: 0,
    backfillInserted: 0,
    backfillTarget: FREEHIRE_BACKFILL_TARGET,
    stoppedReason: 'budget-reached',
  }

  const state = await options.store.read(day)
  report.dayInserted = state.dayInserted
  report.backfillInserted = state.backfillInserted
  report.backfillTarget = state.backfillTarget

  const wanted =
    mode === 'backfill'
      ? Math.max(0, state.backfillTarget - state.backfillInserted)
      : Math.max(0, FREEHIRE_DAILY_LIMIT - state.dayInserted)
  const budget = Math.min(wanted, options.budget ?? wanted)
  if (budget <= 0) {
    report.stoppedReason = mode === 'backfill' ? 'backfill-complete' : 'daily-complete'
    return report
  }

  const owner = `freehire-${now.getTime()}-${Math.random().toString(36).slice(2, 10)}`
  if (!(await options.store.lock(owner))) {
    report.stoppedReason = 'already-running'
    return report
  }

  const maxPages = options.maxPages ?? (mode === 'backfill' ? 260 : 20)
  const tiers = mode === 'backfill' ? FREEHIRE_TIERS : FREEHIRE_TIERS.slice(0, 2)
  const sort = mode === 'daily' ? 'created_at' : 'posted_at'

  try {
    scan: for (const tier of tiers) {
      for (let offset = 0; offset + FREEHIRE_PAGE_SIZE <= FREEHIRE_DEEP_PAGE_LIMIT; offset += FREEHIRE_PAGE_SIZE) {
        if (report.pages >= maxPages) {
          report.stoppedReason = 'page-cap'
          break scan
        }

        await wait(interval)
        const page = await fetchFreehirePage({
          apiKey: options.apiKey,
          tier,
          offset,
          limit: FREEHIRE_PAGE_SIZE,
          sort,
        })
        report.pages += 1
        report.records += page.jobs.length

        const rows: FreehireRow[] = []
        for (const job of page.jobs) {
          const row = normalizeFreehireJob(job)
          if (row) rows.push(row)
        }

        if (rows.length > 0) {
          const written = await options.store.write(rows, {
            mode,
            day,
            dailyLimit: FREEHIRE_DAILY_LIMIT,
            budget: budget - report.inserted,
            fetchedAt,
          })
          report.inserted += written.inserted
          report.skipped += written.skipped
          report.dayInserted = written.dayInserted
          report.backfillInserted = written.backfillInserted
        }

        if (report.inserted >= budget) {
          report.stoppedReason = 'budget-reached'
          break scan
        }
        if (page.jobs.length < FREEHIRE_PAGE_SIZE) break
        if (offset + FREEHIRE_PAGE_SIZE >= page.total) break
      }
    }
    if (report.stoppedReason === 'budget-reached' && report.inserted < budget) {
      report.stoppedReason = 'catalogue-exhausted'
    }
    return report
  } finally {
    await options.store
      .log({
        kind: mode === 'backfill' ? 'freehire-backfill' : 'freehire-daily',
        startedAt: fetchedAt,
        records: report.records,
        inserted: report.inserted,
        skipped: report.skipped,
        reason: report.stoppedReason,
      })
      .catch(() => undefined)
    await options.store.unlock(owner).catch(() => undefined)
  }
}

/**
 * One page of the change feed: every opening, closing and reopening of a
 * posting, oldest first. Pass `cursor` after the first call; `since` only picks
 * the starting point.
 */
export async function fetchFreehireChanges(options: {
  apiKey: string
  since?: string
  cursor?: string
  limit?: number
  fetchImpl?: typeof fetch
  sleep?: (ms: number) => Promise<void>
}): Promise<FreehireChangesPage> {
  const limit = options.limit ?? FREEHIRE_CHANGES_PAGE_SIZE
  const wait = options.sleep ?? sleep
  const doFetch = options.fetchImpl ?? fetch
  const url = new URL(`${FREEHIRE_BASE_URL}/jobs/changes`)
  if (options.cursor) url.searchParams.set('cursor', options.cursor)
  else if (options.since) url.searchParams.set('since', options.since)
  url.searchParams.set('limit', String(limit))

  let lastError: unknown = null
  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    if (attempt > 0) await wait(1_500 * attempt)

    let response: Response
    try {
      response = await doFetch(url, {
        headers: {
          authorization: `Bearer ${options.apiKey}`,
          accept: 'application/json',
        },
      })
    } catch (error) {
      lastError = error
      continue
    }

    if (response.ok) {
      const body = (await response.json()) as {
        data?: FreehireChange[]
        meta?: { next_cursor?: string; has_more?: boolean; available_since?: string }
      }
      return {
        changes: Array.isArray(body.data) ? body.data : [],
        nextCursor: clean(body.meta?.next_cursor),
        hasMore: body.meta?.has_more === true,
        availableSince: clean(body.meta?.available_since),
      }
    }

    if (response.status === 401 || response.status === 403) {
      throw new Error('The freehire API key was rejected. Check the FREEHIRE_API_KEY secret.')
    }

    if (response.status === 429 || response.status === 503 || response.status === 504) {
      const retryAfter = Number(response.headers.get('retry-after') ?? '0')
      lastError = new Error(`freehire answered ${response.status}`)
      if (Number.isFinite(retryAfter) && retryAfter > 0) await wait(retryAfter * 1_000)
      continue
    }

    const text = (await response.text().catch(() => '')).slice(0, 200)
    throw new Error(`freehire request failed: ${response.status} ${text}`)
  }

  if (lastError instanceof Error) throw lastError
  throw new Error('freehire request failed')
}

/**
 * Delist the freehire postings that closed.
 *
 * It walks the change feed from the stored cursor and passes the closed slugs
 * to the store, which deletes the rows and keeps a tombstone. `opened` and
 * `reopened` changes clear a tombstone, so the daily scan can store the posting
 * again. When see a posting several times in one walk, the change with the
 * highest `seq` wins, as freehire's own rule says.
 */
export async function runFreehireClosePlan(options: {
  apiKey: string
  store: FreehireLifecycleStore
  maxPages?: number
  now?: Date
  intervalMs?: number
  sleep?: (ms: number) => Promise<void>
}): Promise<FreehireCloseReport> {
  const now = options.now ?? new Date()
  const startedAt = now.toISOString()
  const wait = options.sleep ?? sleep
  const interval = options.intervalMs ?? FREEHIRE_CLOSE_INTERVAL_MS
  const maxPages = options.maxPages ?? FREEHIRE_CLOSE_MAX_PAGES

  const report: FreehireCloseReport = {
    pages: 0,
    changes: 0,
    closed: 0,
    reopened: 0,
    removed: 0,
    stoppedReason: 'caught-up',
    cursor: null,
  }

  // Highest `seq` per posting across the whole walk.
  const seen = new Map<string, { kind: string; seq: number }>()

  try {
    const state = await options.store.readCursor()
    let cursor = state.cursor
    // A first walk starts when the copy started, not earlier: no stored row is
    // older than that, so an older change cannot affect the map.
    const since =
      state.since ??
      state.mirrorSince ??
      new Date(now.getTime() - FREEHIRE_CHANGE_SEED_HOURS * 3_600_000).toISOString()

    for (;;) {
      if (report.pages >= maxPages) {
        report.stoppedReason = 'page-cap'
        break
      }

      await wait(interval)
      const page = await fetchFreehireChanges({
        apiKey: options.apiKey,
        since: cursor ? undefined : since,
        cursor: cursor ?? undefined,
        limit: FREEHIRE_CHANGES_PAGE_SIZE,
      })
      report.pages += 1
      report.changes += page.changes.length

      for (const change of page.changes) {
        const slug = clean(change.public_slug)
        const kind = clean(change.kind)
        if (!slug || !kind) continue
        const seq = Number(change.seq ?? 0)
        const kept = seen.get(slug)
        if (!kept || seq >= kept.seq) seen.set(slug, { kind, seq: Number.isFinite(seq) ? seq : 0 })
      }

      if (page.nextCursor) cursor = page.nextCursor
      if (!page.hasMore) break
      if (page.changes.length === 0) break
    }

    report.cursor = cursor

    const closedIds: string[] = []
    const reopenedIds: string[] = []
    for (const [slug, change] of seen) {
      const jobId = `freehire:${slug}`
      if (change.kind === 'closed') closedIds.push(jobId)
      else reopenedIds.push(jobId)
    }
    report.closed = closedIds.length
    report.reopened = reopenedIds.length

    if (cursor && (closedIds.length > 0 || reopenedIds.length > 0 || report.pages > 0)) {
      const written = await options.store.close({
        closedIds,
        reopenedIds,
        closedAt: startedAt,
        cursor,
      })
      report.removed = written.removed
      if (written.cursor) report.cursor = written.cursor
    }

    return report
  } catch (error) {
    // A failed walk must say so in the run history, not look like a quiet run.
    report.stoppedReason = 'failed'
    throw error
  } finally {
    await options.store
      .log({
        kind: 'freehire-close',
        startedAt,
        records: report.changes,
        inserted: report.removed,
        skipped: 0,
        reason: report.stoppedReason,
      })
      .catch(() => undefined)
  }
}
