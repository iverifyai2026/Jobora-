import type { Env } from './db'
import { withClient } from './db'
import { normalizeJob } from '../ingest/normalize'
import type { HeadcountJob, JobsChangesResponse } from '../ingest/types'
import type { JobRow } from '../ingest/store'

const BASE_URL = 'https://api.headcountlabs.com'
const MONTHLY_LIMIT = 100_000
const RUN_BUDGET = 20_000
const PAGE_SIZE = 1_000
const MIN_INTERVAL_MS = 1_100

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

async function getState(client: any, key: string): Promise<string | null> {
  const res = await client.query('SELECT value FROM jobora.sync_state WHERE key = $1', [key])
  const value = res.rows[0]?.value
  return typeof value === 'string' ? value : null
}

async function setState(client: any, key: string, value: string): Promise<void> {
  await client.query(
    `INSERT INTO jobora.sync_state (key, value, updated_at) VALUES ($1, $2, now())
     ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    [key, value],
  )
}

async function upsertJobs(client: any, rows: JobRow[]): Promise<void> {
  if (rows.length === 0) return
  const payload = JSON.stringify(
    rows.map((row) => ({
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
    })),
  )
  await client.query(
    `WITH source AS (
       SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(
         job_id text, title text, employer text, city text, region text, country text,
         lat double precision, lng double precision, work_arrangement text, employment_type text,
         pay_min double precision, pay_max double precision, pay_currency text, pay_interval text,
         apply_url text, posting_url text, currentness text, stale boolean,
         posted_at text, first_seen_at text, updated_at text, fetched_at text
       )
     )
     INSERT INTO jobora.jobs (
       job_id, title, employer, city, region, country, lat, lng,
       work_arrangement, employment_type, pay_min, pay_max, pay_currency, pay_interval,
       apply_url, posting_url, currentness, stale, posted_at, first_seen_at, updated_at, fetched_at
     )
     SELECT
       job_id, title, employer, city, region, country, lat, lng,
       work_arrangement, employment_type, pay_min, pay_max, pay_currency, pay_interval,
       apply_url, posting_url, COALESCE(currentness, 'current'), COALESCE(stale, false),
       jobora.try_timestamptz(posted_at),
       jobora.try_timestamptz(first_seen_at),
       jobora.try_timestamptz(updated_at),
       COALESCE(jobora.try_timestamptz(fetched_at), now())
     FROM source
     ON CONFLICT (job_id) DO UPDATE SET
       title = EXCLUDED.title,
       employer = EXCLUDED.employer,
       city = EXCLUDED.city,
       region = EXCLUDED.region,
       country = EXCLUDED.country,
       lat = EXCLUDED.lat,
       lng = EXCLUDED.lng,
       work_arrangement = EXCLUDED.work_arrangement,
       employment_type = EXCLUDED.employment_type,
       pay_min = EXCLUDED.pay_min,
       pay_max = EXCLUDED.pay_max,
       pay_currency = EXCLUDED.pay_currency,
       pay_interval = EXCLUDED.pay_interval,
       apply_url = EXCLUDED.apply_url,
       posting_url = EXCLUDED.posting_url,
       currentness = EXCLUDED.currentness,
       stale = EXCLUDED.stale,
       posted_at = EXCLUDED.posted_at,
       first_seen_at = COALESCE(jobora.jobs.first_seen_at, EXCLUDED.first_seen_at),
       updated_at = EXCLUDED.updated_at,
       fetched_at = EXCLUDED.fetched_at`,
    [payload],
  )
}

async function deleteExpired(client: any, jobIds: string[], expiredAt: string): Promise<void> {
  if (jobIds.length === 0) return
  await client.query(
    `INSERT INTO jobora.expired_jobs (job_id, expired_at)
     SELECT unnest($1::text[]), $2::timestamptz
     ON CONFLICT (job_id) DO NOTHING`,
    [jobIds, expiredAt],
  )
  await client.query('DELETE FROM jobora.jobs WHERE job_id = ANY($1::text[]) ', [jobIds])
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

export async function runSync(env: Env, maxRecords?: number): Promise<SyncReport> {
  const report: SyncReport = { records: 0, inserted: 0, updated: 0, expiredRemoved: 0, stoppedReason: 'caught-up' }
  const fetchedAt = new Date().toISOString()
  const month = fetchedAt.slice(0, 7)

  return withClient(env, async (client) => {
    await client.query('SELECT 1')

    // Manual and scheduled runs can overlap; one session-level lock keeps two
    // cursors from advancing the same changes feed and double-charging quota.
    const lockRes = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock(hashtext('jobora-worker-sync')) AS locked",
    )
    if (!lockRes.rows[0]?.locked) {
      report.stoppedReason = 'already-running'
      return report
    }

    const usedRes = await client.query<{ records: number }>(
      'SELECT COALESCE((SELECT records FROM jobora.quota_ledger WHERE month = $1), 0)::int AS records',
      [month],
    )
    const used = Number(usedRes.rows[0]?.records ?? 0)
    const remaining = Math.max(0, MONTHLY_LIMIT - used)
    const requestedBudget = typeof maxRecords === 'number' && maxRecords > 0 ? maxRecords : configuredBudget(env)
    let budget = Math.min(requestedBudget, remaining)
    if (budget <= 0) {
      report.stoppedReason = 'monthly-budget-spent'
      return report
    }

    let cursor = await getState(client, 'changes.cursor')
    let since = await getState(client, 'changes.since')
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

      await upsertJobs(client, updatedRows)
      // We cannot cheaply distinguish inserted vs updated without a pre-check;
      // count all writes as updated for reporting simplicity.
      report.updated += updatedRows.length
      await deleteExpired(client, expiredIds, fetchedAt)
      report.expiredRemoved += expiredIds.length

      report.records += events.length

      if (page.data.resume_cursor) {
        cursor = page.data.resume_cursor
        await setState(client, 'changes.cursor', cursor)
      }
      if (page.data.snapshot_watermark) {
        since = page.data.snapshot_watermark
        await setState(client, 'changes.since', since)
      }

      // Quota accounting.
      await client.query(
        `INSERT INTO jobora.quota_ledger (month, records, updated_at) VALUES ($1, $2, now())
         ON CONFLICT (month) DO UPDATE SET records = jobora.quota_ledger.records + excluded.records, updated_at = excluded.updated_at`,
        [month, events.length],
      )
      if (page.windowHeader === 'month' && page.usedHeader !== null) {
        await client.query(
          `INSERT INTO jobora.quota_ledger (month, records, updated_at) VALUES ($1, $2, now())
           ON CONFLICT (month) DO UPDATE SET records = GREATEST(jobora.quota_ledger.records, excluded.records), updated_at = excluded.updated_at`,
          [month, page.usedHeader],
        )
      }
      // The API's own remaining figure can only lower this run's budget, never
      // raise it. That covers keys shared with other tools.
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
    await client.query('DELETE FROM jobora.jobs WHERE expired_at IS NOT NULL')

    if (caughtUp) report.stoppedReason = 'caught-up'
    return report
  })
}