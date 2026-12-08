import type { Env } from './supabase'
import { rpc } from './supabase'
import { normalizeJob } from '../ingest/normalize'
import type { HeadcountJob, JobsChangesResponse } from '../ingest/types'
import type { JobRow } from '../ingest/store'

/**
 * Headcount Labs -> Supabase sync, run from the Worker.
 *
 * The provider calls and the budget rules are unchanged. What changed is how a
 * page is persisted: one `jobora_api_sync_write` RPC applies the upserts,
 * tombstones/deletes, cursors and quota accounting in a single transaction, so a
 * page either lands completely or not at all.
 *
 * Overlap protection cannot use a session advisory lock any more (every
 * PostgREST call is its own connection), so a short-lived row in
 * `jobora.sync_state` is claimed instead; a claim left behind by a killed
 * invocation expires after SYNC_LOCK_TTL_SECONDS.
 */

const BASE_URL = 'https://api.headcountlabs.com'
const MONTHLY_LIMIT = 100_000
const RUN_BUDGET = 20_000
const PAGE_SIZE = 1_000
const MIN_INTERVAL_MS = 1_100
const SYNC_LOCK_TTL_SECONDS = 600

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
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
  expiredRemoved: number
  stoppedReason: string
}

function configuredBudget(env: Env): number {
  const parsed = Number(env.JOBORA_SYNC_MAX_RECORDS)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : RUN_BUDGET
}

type SyncState = { cursor?: string | null; since?: string | null; used?: number }
type SyncWriteResult = { upserted?: number; expiredRemoved?: number }

export async function runSync(env: Env, maxRecords?: number): Promise<SyncReport> {
  const report: SyncReport = { records: 0, inserted: 0, updated: 0, expiredRemoved: 0, stoppedReason: 'caught-up' }
  const fetchedAt = new Date().toISOString()
  const month = fetchedAt.slice(0, 7)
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
    const state = await rpc<SyncState>(env, 'jobora_api_sync_read', { p_month: month })
    const used = Number(state?.used ?? 0)
    const remaining = Math.max(0, MONTHLY_LIMIT - used)
    const requestedBudget = typeof maxRecords === 'number' && maxRecords > 0 ? maxRecords : configuredBudget(env)
    let budget = Math.min(requestedBudget, remaining)
    if (budget <= 0) {
      report.stoppedReason = 'monthly-budget-spent'
      return report
    }

    let cursor = typeof state?.cursor === 'string' ? state.cursor : null
    let since = typeof state?.since === 'string' ? state.since : null
    if (!since) since = new Date(Date.now() - 7 * 86_400_000).toISOString()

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

      const updatedRows: JobRow[] = []
      const expiredIds: string[] = []
      for (const event of events) {
        if (event.type === 'expired') {
          expiredIds.push(event.job_id)
          continue
        }
        if ((event.type === 'created' || event.type === 'updated') && event.job) {
          const row = normalizeJob(event.job as HeadcountJob, fetchedAt)
          if (!row) continue
          updatedRows.push(row)
        }
      }

      // One transaction per page: rows, tombstones, cursors and quota together.
      await rpc<SyncWriteResult>(
        env,
        'jobora_api_sync_write',
        {
          p_rows: updatedRows.map(toPayload),
          p_expired_ids: expiredIds.length > 0 ? expiredIds : null,
          p_expired_at: fetchedAt,
          p_cursor: page.data.resume_cursor ?? null,
          p_since: page.data.snapshot_watermark ?? null,
          p_month: month,
          p_charge: events.length,
          // The API's own figure is applied with GREATEST, so it can only raise
          // the ledger, never lower it.
          p_api_used: page.windowHeader === 'month' ? page.usedHeader : null,
        },
        { retries: 0 },
      )

      // Inserted vs updated is not distinguishable without a pre-check; every
      // write counts as updated, as before.
      report.updated += updatedRows.length
      report.expiredRemoved += expiredIds.length
      report.records += events.length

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
        report.stoppedReason = 'weekly-budget-reached'
        break
      }
    }

    // Safety net for rows explicitly marked expired. Never remove jobs merely
    // because their currentness is uncertain.
    await rpc<number>(env, 'jobora_api_purge_expired', {}, { retries: 0 })

    if (caughtUp) report.stoppedReason = 'caught-up'
    return report
  } finally {
    await rpc(env, 'jobora_api_sync_unlock', { p_owner: owner }, { retries: 0 }).catch((error) => {
      console.error('[jobora-sync] could not release the sync lock', error instanceof Error ? error.message : 'unknown error')
    })
  }
}
