import type { Env } from './supabase'
import { rpc } from './supabase'
import { normalizeJob } from '../ingest/normalize'
import type { HeadcountJob, JobsChangesResponse } from '../ingest/types'
import type { JobRow } from '../ingest/store'

/**
 * Headcount Labs -> Supabase sync, run from the Worker.
 *
 * Collection policy
 *   - Headcount Labs allows 100,000 records per month. This plan spends at most
 *     20,000 per ISO week (about 87,000 per month), which leaves room for a
 *     late or repeated run without ever hitting the monthly cap.
 *   - The changes feed is read from a stored cursor, so a page is never
 *     requested twice. A job whose `job_updated_at` is already stored is not
 *     written again.
 *   - Expired jobs are deleted, and their id is tombstoned so a later page can
 *     never write them back. The purge also removes rows the provider marks as
 *     not current.
 *
 * The provider calls and the budget rules are otherwise unchanged. What changed
 * is how a page is persisted: one `jobora_api_sync_write` RPC applies the
 * upserts, tombstones/deletes, cursors and quota accounting in a single
 * transaction, so a page either lands completely or not at all.
 *
 * Overlap protection cannot use a session advisory lock any more (every
 * PostgREST call is its own connection), so a short-lived row in
 * `jobora.sync_state` is claimed instead; a claim left behind by a killed
 * invocation expires after SYNC_LOCK_TTL_SECONDS.
 */

const BASE_URL = 'https://api.headcountlabs.com'
/** The plan's allowance. */
const MONTHLY_LIMIT = 100_000
/** The collection policy: at most 20,000 records each ISO week. */
const WEEKLY_LIMIT = 20_000
const PAGE_SIZE = 1_000
const MIN_INTERVAL_MS = 1_100
const SYNC_LOCK_TTL_SECONDS = 600

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Monday 00:00 UTC of the week that holds `date`, in epoch ms. */
function isoWeekStart(date: Date): number {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  const weekday = day.getUTCDay() || 7
  day.setUTCDate(day.getUTCDate() - (weekday - 1))
  return day.getTime()
}

/** ISO week key, e.g. 2026-W50. Used as the weekly ledger row. */
export function isoWeekKey(date: Date): string {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()))
  // ISO weeks start on Monday; shift to the Thursday of this week.
  const weekday = day.getUTCDay() || 7
  day.setUTCDate(day.getUTCDate() + 4 - weekday)
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1)
  const week = Math.ceil(((day.getTime() - yearStart) / 86_400_000 + 1) / 7)
  return `${day.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

type FetchResult = {
  data: JobsChangesResponse
  usedHeader: number | null
  remainingHeader: number | null
  windowHeader: string
}

async function fetchChanges(env: Env, after: string | null, since: string, limit: number): Promise<FetchResult> {
  const url = new URL(`${BASE_URL}/v1/jobs/changes`)
  url.searchParams.set('types', 'created,updated,expired')
  url.searchParams.set('limit', String(limit))
  if (after) url.searchParams.set('after', after)
  else url.searchParams.set('since', since)

  let lastError: unknown = null
  for (let attempt = 0; attempt <= 4; attempt += 1) {
    await sleep(MIN_INTERVAL_MS)
    let response: Response
    try {
      response = await fetch(url, {
        headers: {
          authorization: `Bearer ${env.HEADCOUNTLABS_API_KEY}`,
          accept: 'application/json',
        },
      })
    } catch (error) {
      lastError = error
      await sleep(1_000 * (attempt + 1))
      continue
    }

    const usedRaw = response.headers.get('X-Data-Records-Used')
    const usedHeader = usedRaw !== null && Number.isFinite(Number(usedRaw)) ? Number(usedRaw) : null
    const remainingRaw = response.headers.get('X-Data-Records-Remaining')
    const remainingHeader =
      remainingRaw !== null && Number.isFinite(Number(remainingRaw)) ? Number(remainingRaw) : null
    const windowHeader = (response.headers.get('X-Data-Records-Window') ?? '').toLowerCase()

    if (response.ok) {
      const data = (await response.json()) as JobsChangesResponse
      return { data, usedHeader, remainingHeader, windowHeader }
    }

    if (response.status === 429 || response.status === 503 || response.status === 504) {
      lastError = new Error(`Headcount Labs ${response.status}`)
      await sleep(2_000 * (attempt + 1))
      continue
    }

    const body = await response.text().catch(() => '')
    throw new Error(`Headcount Labs request failed: ${response.status} ${body.slice(0, 200)}`)
  }

  if (lastError instanceof Error) throw lastError
  throw new Error('Headcount Labs request failed')
}

/** The RPC takes the same snake_case payload the pg version bound as jsonb. */
function toPayload(row: JobRow) {
  return {
    job_id: row.jobId,
    title: row.title,
    employer: row.employer,
    city: row.city,
    region: row.region,
    country: row.country,
    lat: row.lat,
    lng: row.lng,
    work_arrangement: row.workArrangement,
    employment_type: row.employmentType,
    pay_min: row.payMin,
    pay_max: row.payMax,
    pay_currency: row.payCurrency,
    pay_interval: row.payInterval,
    apply_url: row.applyUrl,
    posting_url: row.postingUrl,
    currentness: row.currentness,
    stale: row.stale,
    posted_at: row.postedAt,
    first_seen_at: row.firstSeenAt,
    updated_at: row.updatedAt,
    fetched_at: row.fetchedAt,
  }
}

export type SyncReport = {
  records: number
  inserted: number
  updated: number
  unchanged: number
  expiredRemoved: number
  week: string
  weekUsed: number
  weeklyLimit: number
  stoppedReason: string
}

function configuredWeeklyBudget(env: Env): number {
  const parsed = Number(env.JOBORA_SYNC_WEEKLY_RECORDS)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : WEEKLY_LIMIT
}

function configuredBudget(env: Env): number {
  const parsed = Number(env.JOBORA_SYNC_MAX_RECORDS)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : WEEKLY_LIMIT
}

type SyncState = { cursor?: string | null; since?: string | null; used?: number; weekUsed?: number }
type SyncWriteResult = { upserted?: number; expiredRemoved?: number }

/** Epoch ms for an ISO string or a Postgres timestamp text; null if unusable. */
function moment(value: string | null | undefined): number | null {
  if (!value) return null
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? null : parsed
}

export async function runSync(env: Env, maxRecords?: number): Promise<SyncReport> {
  const now = new Date()
  const fetchedAt = now.toISOString()
  const month = fetchedAt.slice(0, 7)
  const week = isoWeekKey(now)
  const weeklyLimit = configuredWeeklyBudget(env)

  const report: SyncReport = {
    records: 0,
    inserted: 0,
    updated: 0,
    unchanged: 0,
    expiredRemoved: 0,
    week,
    weekUsed: 0,
    weeklyLimit,
    stoppedReason: 'caught-up',
  }
  const owner = crypto.randomUUID()

  const acquired = await rpc<boolean>(
    env,
    'jobora_api_sync_lock',
    { p_owner: owner, p_ttl_seconds: SYNC_LOCK_TTL_SECONDS },
    { retries: 0 },
  )
  if (acquired !== true) {
    report.stoppedReason = 'already-running'
    return report
  }

  try {
    // Expired rows are removed on every run, whatever the budget says.
    report.expiredRemoved += Number((await rpc<number>(env, 'jobora_api_purge_expired', {}, { retries: 0 })) ?? 0)

    const state = await rpc<SyncState>(env, 'jobora_api_sync_read', { p_month: month, p_week: week })
    const usedMonth = Number(state?.used ?? 0)
    const usedWeek = Number(state?.weekUsed ?? 0)
    report.weekUsed = usedWeek

    const monthlyRemaining = Math.max(0, MONTHLY_LIMIT - usedMonth)
    const weeklyRemaining = Math.max(0, weeklyLimit - usedWeek)
    const requestedBudget =
      typeof maxRecords === 'number' && maxRecords > 0 ? maxRecords : configuredBudget(env)

    // Pace the week instead of spending all 20,000 in the first run. The target
    // rises with time since Monday, plus one run of headroom, so a run that was
    // skipped can be caught up later.
    const elapsed = now.getTime() - isoWeekStart(now) + 6 * 3_600_000
    const pacedTarget = Math.ceil(weeklyLimit * Math.min(1, elapsed / (7 * 86_400_000)))
    const pacedRemaining = Math.max(0, pacedTarget - usedWeek)
    let budget = Math.min(requestedBudget, monthlyRemaining, weeklyRemaining, pacedRemaining)

    if (weeklyRemaining <= 0) {
      report.stoppedReason = 'weekly-budget-spent'
      return report
    }
    if (monthlyRemaining <= 0) {
      report.stoppedReason = 'monthly-budget-spent'
      return report
    }
    if (budget <= 0) {
      report.stoppedReason = 'weekly-pace-reached'
      return report
    }

    let cursor = typeof state?.cursor === 'string' ? state.cursor : null
    let since = typeof state?.since === 'string' ? state.since : null
    if (!since) since = new Date(now.getTime() - 7 * 86_400_000).toISOString()

    let caughtUp = false
    while (report.records < budget) {
      const pageLimit = Math.min(PAGE_SIZE, budget - report.records)
      if (pageLimit <= 0) break
      const page = await fetchChanges(env, cursor, since, pageLimit)
      const events = page.data.data ?? []
      if (events.length === 0) {
        report.stoppedReason = 'empty-page'
        break
      }

      // One entry per job id: the last event for an id wins, so a job that
      // appears twice in a page is written once.
      const candidates = new Map<string, JobRow>()
      const expiredIds: string[] = []
      for (const event of events) {
        if (event.type === 'expired') {
          expiredIds.push(event.job_id)
          continue
        }
        if ((event.type === 'created' || event.type === 'updated') && event.job) {
          const row = normalizeJob(event.job as HeadcountJob, fetchedAt)
          if (!row) continue
          candidates.set(row.jobId, row)
        }
      }

      // A job already stored at the same job_updated_at is not collected again.
      let rows: JobRow[] = []
      if (candidates.size > 0) {
        const ids = [...candidates.keys()]
        const seen = await rpc<Record<string, string>>(env, 'jobora_api_seen', { p_ids: ids })
        for (const row of candidates.values()) {
          const stored = seen?.[row.jobId]
          if (stored !== undefined && moment(stored) !== null && moment(stored) === moment(row.updatedAt)) {
            report.unchanged += 1
            continue
          }
          rows.push(row)
        }
      }

      // One transaction per page: rows, tombstones, cursors and quota together.
      await rpc<SyncWriteResult>(
        env,
        'jobora_api_sync_write',
        {
          p_rows: rows.map(toPayload),
          p_expired_ids: expiredIds.length > 0 ? expiredIds : null,
          p_expired_at: fetchedAt,
          p_cursor: page.data.resume_cursor ?? null,
          p_since: page.data.snapshot_watermark ?? null,
          p_month: month,
          p_charge: events.length,
          // The API's own figure is applied with GREATEST, so it can only raise
          // the ledger, never lower it.
          p_api_used: page.windowHeader === 'month' ? page.usedHeader : null,
          p_week: week,
          p_week_charge: events.length,
        },
        { retries: 0 },
      )

      // Inserted vs updated is not distinguishable without a pre-check; every
      // stored row counts as updated, as before.
      report.updated += rows.length
      report.expiredRemoved += expiredIds.length
      report.records += events.length
      report.weekUsed += events.length

      if (page.data.resume_cursor) cursor = page.data.resume_cursor
      if (page.data.snapshot_watermark) since = page.data.snapshot_watermark

      // The API's own remaining figure can only lower this run's budget.
      if (page.windowHeader === 'month' && page.remainingHeader !== null) {
        budget = Math.min(budget, report.records + Math.max(0, page.remainingHeader))
      }

      if (!page.data.has_more) {
        caughtUp = true
        break
      }
      if (report.records >= budget) {
        report.stoppedReason = 'weekly-pace-reached'
        break
      }
    }

    if (caughtUp) report.stoppedReason = 'caught-up'
    return report
  } finally {
    await rpc(env, 'jobora_api_sync_unlock', { p_owner: owner }, { retries: 0 }).catch((error) => {
      console.error('[jobora-sync] could not release the sync lock', error instanceof Error ? error.message : 'unknown error')
    })
  }
}
