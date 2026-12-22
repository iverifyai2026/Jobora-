/**
 * The jobdata (jobdataapi.com) collection plan.
 *
 * jobdata is the third job feed. It fills the board with up to 100,000 of the
 * newest roles, with stated-salary roles first, then remote roles, then the
 * rest of the latest roles.
 *
 * Priority
 *   1. remote roles with a stated salary,
 *   2. every other role with a stated salary,
 *   3. remote roles without a salary,
 *   4. the newest roles of any kind (this fills the 100,000 target).
 * Newest first inside each group (`published` descending).
 *
 * This module has no imports on purpose: the Cloudflare Worker and a local Node
 * runner execute the same plan, only the database writer differs.
 */

export const JOBDATA_BASE_URL = 'https://jobdataapi.com/api/jobs/'
export const JOBDATA_BACKFILL_TARGET = 100_000
export const JOBDATA_DAILY_LIMIT = 500
export const JOBDATA_DEFAULT_PAGE_SIZE = 1_000
export const JOBDATA_MAX_PAGE_SIZE = 4_000

export type JobDataApiCompany = {
  name?: string | null
}

export type JobDataApiCountry = {
  code?: string | null
  name?: string | null
}

export type JobDataApiCity = {
  name?: string | null
}

export type JobDataApiType = {
  name?: string | null
}

export type JobDataApiJob = {
  id?: number | string | null
  title?: string | null
  company?: JobDataApiCompany | null
  location?: string | null
  cities?: JobDataApiCity[] | null
  countries?: JobDataApiCountry[] | null
  types?: JobDataApiType[] | null
  has_remote?: boolean | null
  work_mode?: number | string | null
  published?: string | null
  expired?: string | null
  application_url?: string | null
  salary_min?: number | string | null
  salary_max?: number | string | null
  salary_currency?: string | null
}

export type JobDataApiResponse = {
  count?: number
  next?: string | null
  results?: JobDataApiJob[]
}

export type JobDataRow = {
  job_id: string
  title: string | null
  employer: string | null
  city: string | null
  country: string | null
  work_arrangement: string | null
  employment_type: string | null
  pay_min: number | null
  pay_max: number | null
  pay_currency: string | null
  pay_interval: string | null
  apply_url: string | null
  posting_url: string | null
  posted_at: string | null
  first_seen_at: string | null
  updated_at: string | null
}

export type JobDataMode = 'backfill' | 'daily'

export type JobDataState = {
  dayInserted: number
  backfillInserted: number
  backfillTarget: number
}

export type JobDataWriteInput = {
  mode: JobDataMode
  day: string
  dailyLimit: number
  budget: number
  fetchedAt: string
}

export type JobDataWriteResult = {
  inserted: number
  candidates: number
  skipped: number
  dayInserted: number
  backfillInserted: number
}

export type JobDataRunLog = {
  kind: string
  startedAt: string
  records: number
  inserted: number
  skipped: number
  reason: string
}

export type JobDataStore = {
  read(day: string): Promise<JobDataState>
  write(rows: JobDataRow[], input: JobDataWriteInput): Promise<JobDataWriteResult>
  log(run: JobDataRunLog): Promise<unknown>
}

export type JobDataStream = {
  name: string
  params: Record<string, string>
}

/** The priority streams, in order. */
export const JOBDATA_STREAMS: JobDataStream[] = [
  { name: 'remote-salary', params: { has_remote: 'true', min_salary: '1' } },
  { name: 'salary', params: { min_salary: '1' } },
  { name: 'remote', params: { has_remote: 'true' } },
  { name: 'latest', params: {} },
]

export type JobDataReport = {
  mode: JobDataMode
  records: number
  inserted: number
  skipped: number
  dayInserted: number
  backfillInserted: number
  backfillTarget: number
  targetReached: boolean
  stoppedReason: string
  streams: Record<string, number>
  errors: Record<string, string>
}

export type JobDataPlanOptions = {
  apiKey: string
  mode: JobDataMode
  store: JobDataStore
  /** Maximum new rows to insert in this run. */
  budget?: number
  /** Maximum API pages to read in this run. */
  maxPages?: number
  pageSize?: number
  day?: string
  now?: Date
  fetchImpl?: typeof fetch
}

export class JobDataApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'JobDataApiError'
    this.status = status
  }
}

function positiveInt(value: unknown, fallback: number, max?: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback
  const whole = Math.floor(parsed)
  return max ? Math.min(max, whole) : whole
}

function amount(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? value : null
  if (typeof value === 'string') {
    const parsed = Number(value)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
  }
  return null
}

function clean(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function isoOrNull(value: unknown): string | null {
  const text = clean(value)
  if (!text) return null
  const parsed = Date.parse(text)
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString()
}

function workArrangement(job: JobDataApiJob): string | null {
  const mode = Number(job.work_mode)
  if (mode === 1) return 'hybrid'
  if (mode === 2 || mode === 3) return 'remote'
  if (job.has_remote === true) return 'remote'
  // No remote signal: leave empty instead of guessing on-site.
  return null
}

/** Turn one API job into a row, or null when the job cannot be shown. */
export function toJobDataRow(job: JobDataApiJob, fetchedAt: string): JobDataRow | null {
  const id = job?.id
  if (id === null || id === undefined || String(id).trim() === '') return null
  const title = clean(job.title)
  const employer = clean(job.company?.name)
  if (!title || !employer) return null

  // Skip a posting that the API already marks as expired.
  const expired = isoOrNull(job.expired)
  if (expired && Date.parse(expired) <= Date.parse(fetchedAt)) return null

  const min = amount(job.salary_min)
  const max = amount(job.salary_max)
  const hasSalary = min !== null || max !== null

  const country =
    clean(job.countries?.[0]?.code)?.toUpperCase() ??
    clean(job.countries?.[0]?.name)?.toUpperCase() ??
    null
  const city = clean(job.cities?.[0]?.name)
  const type = clean(job.types?.[0]?.name)
  const url = clean(job.application_url)
  const postedAt = isoOrNull(job.published)

  return {
    job_id: `jobdata:${String(id).trim()}`,
    title,
    employer,
    city,
    country,
    work_arrangement: workArrangement(job),
    employment_type: type,
    pay_min: min,
    pay_max: max,
    pay_currency: hasSalary ? (clean(job.salary_currency)?.toUpperCase() ?? null) : null,
    pay_interval: hasSalary ? 'year' : null,
    apply_url: url,
    posting_url: null,
    posted_at: postedAt,
    first_seen_at: postedAt ?? fetchedAt,
    updated_at: postedAt ?? fetchedAt,
  }
}

function dayKey(now: Date): string {
  return now.toISOString().slice(0, 10)
}

async function fetchPage(
  fetchImpl: typeof fetch,
  apiKey: string,
  stream: JobDataStream,
  page: number,
  pageSize: number,
  signal?: AbortSignal,
): Promise<JobDataApiResponse> {
  const url = new URL(JOBDATA_BASE_URL)
  for (const [key, value] of Object.entries(stream.params)) url.searchParams.set(key, value)
  url.searchParams.set('page', String(page))
  url.searchParams.set('page_size', String(pageSize))
  // Descriptions are not stored and make the answer several times larger.
  url.searchParams.set('description_off', 'true')

  let response: Response
  try {
    response = await fetchImpl(url.toString(), {
      headers: {
        accept: 'application/json',
        authorization: `Api-Key ${apiKey}`,
      },
      signal,
    })
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'network error'
    throw new JobDataApiError(`jobdata request failed: ${detail}`, 503)
  }

  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 240)
    throw new JobDataApiError(
      `jobdata request failed: ${response.status}${detail ? ` ${detail}` : ''}`,
      response.status,
    )
  }

  const body = (await response.json()) as JobDataApiResponse
  return {
    count: typeof body.count === 'number' ? body.count : undefined,
    next: typeof body.next === 'string' ? body.next : null,
    results: Array.isArray(body.results) ? body.results : [],
  }
}

/**
 * Run one backfill or daily pass. The caller owns overlap protection (the lock)
 * and the single database transaction of each page.
 */
export async function runJobDataPlan(options: JobDataPlanOptions): Promise<JobDataReport> {
  const now = options.now ?? new Date()
  const fetchedAt = now.toISOString()
  const day = options.day ?? dayKey(now)
  const fetchImpl = options.fetchImpl ?? fetch
  const pageSize = positiveInt(options.pageSize, JOBDATA_DEFAULT_PAGE_SIZE, JOBDATA_MAX_PAGE_SIZE)

  const state = await options.store.read(day)
  const backfillTarget = Math.max(1, state.backfillTarget || JOBDATA_BACKFILL_TARGET)

  const remaining =
    options.mode === 'backfill'
      ? Math.max(0, backfillTarget - state.backfillInserted)
      : Math.max(0, JOBDATA_DAILY_LIMIT - state.dayInserted)

  const report: JobDataReport = {
    mode: options.mode,
    records: 0,
    inserted: 0,
    skipped: 0,
    dayInserted: state.dayInserted,
    backfillInserted: state.backfillInserted,
    backfillTarget,
    targetReached: options.mode === 'backfill' ? state.backfillInserted >= backfillTarget : false,
    stoppedReason: 'target-reached',
    streams: {},
    errors: {},
  }

  if (remaining <= 0) {
    report.stoppedReason = options.mode === 'backfill' ? 'target-reached' : 'daily-limit-reached'
    return report
  }

  const requestedBudget = positiveInt(options.budget, remaining)
  const budget = Math.min(requestedBudget, remaining)
  const maxPages = positiveInt(options.maxPages, 4)
  let pagesRead = 0
  let insertedThisRun = 0
  const seen = new Set<string>()
  const streams: JobDataStream[] = []

  for (const stream of JOBDATA_STREAMS) {
    if (insertedThisRun >= budget || pagesRead >= maxPages) break
    streams.push(stream)
  }

  let stoppedReason = 'page-limit-reached'
  let finishedAllStreams = true

  for (const stream of streams) {
    report.streams[stream.name] = 0
    let page = 1
    const startPagesRead = pagesRead
    const startInserted = insertedThisRun

    while (insertedThisRun < budget && pagesRead < maxPages) {
      let body: JobDataApiResponse
      try {
        body = await fetchPage(fetchImpl, options.apiKey, stream, page, pageSize)
      } catch (error) {
        // A plan without access to a filter rejects it with 4xx; skip the
        // stream and keep the others so the feed still fills.
        if (error instanceof JobDataApiError && error.status >= 400 && error.status < 500 && page === 1) {
          report.streams[stream.name] = -1
          report.errors[stream.name] = error.message
          break
        }
        throw error
      }

      pagesRead += 1
      const results = body.results ?? []
      if (results.length === 0) break

      const rows: JobDataRow[] = []
      for (const job of results) {
        const row = toJobDataRow(job, fetchedAt)
        if (!row) continue
        if (seen.has(row.job_id)) continue
        seen.add(row.job_id)
        rows.push(row)
      }

      const remainingBudget = budget - insertedThisRun
      if (rows.length > 0 && remainingBudget > 0) {
        const result = await options.store.write(rows, {
          mode: options.mode,
          day,
          dailyLimit: JOBDATA_DAILY_LIMIT,
          budget: remainingBudget,
          fetchedAt,
        })
        insertedThisRun += result.inserted
        report.inserted = insertedThisRun
        report.skipped += Math.max(0, rows.length - result.inserted)
        report.dayInserted = result.dayInserted
        report.backfillInserted = result.backfillInserted
        report.streams[stream.name] += result.inserted
      }
      report.records += results.length

      const total = typeof body.count === 'number' ? body.count : null
      if (results.length < pageSize) break
      if (total !== null && page * pageSize >= total) break
      if (!body.next) break
      page += 1
    }

    // The stream ended before its page cap: the next stream can start.
    if (pagesRead - startPagesRead < maxPages - startPagesRead && insertedThisRun - startInserted >= 0) {
      // Nothing to do; the outer loop decides whether more streams fit.
    }
    if (pagesRead >= maxPages && insertedThisRun < budget) {
      finishedAllStreams = false
      break
    }
  }

  if (options.mode === 'backfill') {
    report.backfillInserted = Math.max(report.backfillInserted, state.backfillInserted)
    report.targetReached = report.backfillInserted >= backfillTarget
  }

  if (insertedThisRun >= budget) {
    stoppedReason = report.targetReached ? 'target-reached' : 'budget-reached'
  } else if (report.targetReached) {
    stoppedReason = 'target-reached'
  } else if (finishedAllStreams && pagesRead > 0) {
    stoppedReason = 'caught-up'
  } else if (pagesRead === 0) {
    stoppedReason = Object.keys(report.errors).length > 0 ? 'all-streams-error' : 'nothing-fetched'
  } else {
    stoppedReason = 'page-limit-reached'
  }
  report.stoppedReason = stoppedReason

  return report
}
