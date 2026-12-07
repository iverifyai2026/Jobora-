import type { IngestConfig } from './config.ts'
import type { HeadcountClient } from './headcountClient.ts'
import { QuotaExceededError, StaleCursorError } from './headcountClient.ts'
import { normalizeJob } from './normalize.ts'
import type { JobStore, JobRow, RunResult } from './store.ts'
import type { JobListResponse } from './types.ts'

/**
 * The sync planner.
 *
 * Three jobs, one budget:
 *   1. `runBackfill` spends at most 50,000 records in total on the initial load,
 *      never re-requesting a page it already completed and never spending the
 *      month's whole allowance (one weekly run is always kept in reserve).
 *   2. `runWeekly` reads the changes feed for created and expired events only, so
 *      a job already stored is never fetched again, and an expired event deletes
 *      the job plus leaves a tombstone so it cannot come back.
 *   3. `runPurge` is the safety net that removes anything not current.
 *
 * Every response is charged against the UTC month before the next request is
 * made, and the API's own `X-Data-Records-Remaining` header can only lower the
 * budget, never raise it.
 */

export type Logger = (message: string) => void

const DAY_MS = 86_400_000

export function monthKey(date: Date): string {
  return date.toISOString().slice(0, 7)
}

/** Records still available in this UTC month, from the ledger and the API headers. */
export function monthlyRemaining(
  store: JobStore,
  client: HeadcountClient,
  config: IngestConfig,
  now: Date,
): number {
  const fromLedger = config.monthlyRecordLimit - store.recordsForMonth(monthKey(now))
  const fromHeaders = client.monthlyRecordsRemaining()
  const remaining = fromHeaders === null ? fromLedger : Math.min(fromLedger, fromHeaders)
  return Math.max(0, Math.floor(remaining))
}

function recordUsage(store: JobStore, client: HeadcountClient, month: string, records: number, now: Date): void {
  store.addRecords(month, records, now)
  const usage = client.usageSnapshot()
  if (usage.scope === 'month' && usage.used !== null) store.reconcileMonth(month, usage.used, now)
}

export async function runBackfill(
  store: JobStore,
  client: HeadcountClient,
  config: IngestConfig,
  options: { now?: Date; target?: number; log?: Logger } = {},
): Promise<RunResult> {
  const now = options.now ?? new Date()
  const log = options.log ?? (() => {})
  const month = monthKey(now)
  const fetchedAt = now.toISOString()
  const runId = store.startRun('backfill', now)
  const result: RunResult = {
    kind: 'backfill',
    records: 0,
    inserted: 0,
    duplicates: 0,
    expiredRemoved: 0,
    stoppedReason: 'goal-met',
  }

  const alreadyStored = Number(store.getState('backfill.newJobs') ?? '0')
  const stillNeeded = Math.max(0, (options.target ?? config.backfillTarget) - alreadyStored)
  // Keep one weekly run's records untouched so freshness syncs never stall.
  const room = Math.max(0, monthlyRemaining(store, client, config, now) - config.weeklyTarget)
  const goal = Math.min(stillNeeded, room)

  if (stillNeeded === 0) {
    result.stoppedReason = 'backfill-complete'
  } else if (goal === 0) {
    result.stoppedReason = 'monthly-budget-reserved'
  } else {
    let cursor = store.getState('backfill.cursor')
    let restarted = false
    let emptyPages = 0

    drain: for (;;) {
      if (result.inserted >= goal) {
        result.stoppedReason = 'target-reached'
        break
      }
      if (monthlyRemaining(store, client, config, now) <= 0) {
        result.stoppedReason = 'monthly-budget-spent'
        break
      }

      let page: JobListResponse
      try {
        page = await client.listJobs({ cursor, limit: config.pageSize, fields: config.fields })
      } catch (error) {
        if (error instanceof QuotaExceededError) {
          result.stoppedReason = 'quota-exceeded'
          break
        }
        if (error instanceof StaleCursorError && cursor !== null && !restarted) {
          restarted = true
          cursor = null
          store.clearState('backfill.cursor')
          log('stored backfill cursor is from an older catalog snapshot; restarting from page 1')
          continue
        }
        throw error
      }

      const jobs = page.data ?? []
      const rows: JobRow[] = []
      for (const job of jobs) {
        const row = normalizeJob(job, fetchedAt)
        if (row) rows.push(row)
      }
      const { inserted, duplicates } = store.insertNewJobs(rows)

      result.records += jobs.length
      result.inserted += inserted
      result.duplicates += duplicates
      recordUsage(store, client, month, jobs.length, now)
      store.setState('backfill.newJobs', String(alreadyStored + result.inserted), now)

      cursor = page.next_cursor
      if (cursor) store.setState('backfill.cursor', cursor, now)
      else store.clearState('backfill.cursor')

      // The cloud copy must keep up with the local one before the next page is paid for.
      await store.flushMirror()

      log(
        `backfill page: ${jobs.length} records, ${inserted} new, ${duplicates} already known ` +
          `(${result.inserted}/${goal} this run, ${result.records} records spent)`,
      )

      emptyPages = inserted === 0 ? emptyPages + 1 : 0
      if (emptyPages >= 3) {
        result.stoppedReason = 'no-new-jobs'
        break drain
      }
      if (!cursor) {
        result.stoppedReason = 'catalog-exhausted'
        break
      }
    }
  }

  if (alreadyStored + result.inserted >= (options.target ?? config.backfillTarget)) {
    store.setState('backfill.complete', now.toISOString(), now)
  }
  store.finishRun(runId, result, now)
  return result
}

export async function runWeekly(
  store: JobStore,
  client: HeadcountClient,
  config: IngestConfig,
  options: { now?: Date; force?: boolean; log?: Logger } = {},
): Promise<RunResult> {
  const now = options.now ?? new Date()
  const log = options.log ?? (() => {})
  const month = monthKey(now)
  const fetchedAt = now.toISOString()
  const runId = store.startRun('weekly', now)
  const result: RunResult = {
    kind: 'weekly',
    records: 0,
    inserted: 0,
    duplicates: 0,
    expiredRemoved: 0,
    stoppedReason: 'caught-up',
  }

  const lastRun = store.lastRunAt('weekly')
  if (!options.force && lastRun) {
    const elapsed = now.getTime() - new Date(lastRun).getTime()
    if (elapsed < config.weeklyIntervalDays * DAY_MS) {
      result.stoppedReason = 'not-due'
      store.finishRun(runId, result, now)
      return result
    }
  }

  const budget = Math.min(config.weeklyTarget, monthlyRemaining(store, client, config, now))
  if (budget <= 0) {
    result.stoppedReason = 'monthly-budget-spent'
    result.expiredRemoved = store.purgeExpired()
    store.finishRun(runId, result, now)
    return result
  }

  let cursor = store.getState('changes.cursor')
  const since =
    store.getState('changes.since') ?? new Date(now.getTime() - config.weeklyIntervalDays * DAY_MS).toISOString()
  let restarted = false

  drain: for (;;) {
    let page
    try {
      page = await client.listChanges({ after: cursor, since, limit: config.changesPageSize })
    } catch (error) {
      if (error instanceof QuotaExceededError) {
        result.stoppedReason = 'quota-exceeded'
        break
      }
      if (error instanceof StaleCursorError && cursor !== null && !restarted) {
        restarted = true
        cursor = null
        store.clearState('changes.cursor')
        log('stored changes cursor is from an older catalog snapshot; resuming from the stored watermark')
        continue
      }
      throw error
    }

    const events = page.data ?? []
    const newJobs: JobRow[] = []
    const expiredIds: string[] = []
    for (const event of events) {
      if (event.type === 'expired') {
        expiredIds.push(event.job_id)
        continue
      }
      // `updated` events describe jobs already stored, so their bodies are ignored.
      if (event.type === 'created' && event.job) {
        const row = normalizeJob(event.job, fetchedAt)
        if (row) newJobs.push(row)
      }
    }

    const { inserted, duplicates } = store.insertNewJobs(newJobs)
    const removed = store.deleteExpiredJobs(expiredIds, fetchedAt)

    result.records += events.length
    result.inserted += inserted
    result.duplicates += duplicates
    result.expiredRemoved += removed
    recordUsage(store, client, month, events.length, now)

          if (page.resume_cursor) store.setState('changes.cursor', page.resume_cursor, now)
      store.setState('changes.since', page.snapshot_watermark, now)

      // Expiry is already tombstoned in the cloud copy by this point.
      await store.flushMirror()


    log(
      `changes page: ${events.length} events, ${inserted} new jobs, ${removed} expired removed ` +
        `(${result.records}/${budget} records this run)`,
    )

    if (!page.has_more) {
      result.stoppedReason = 'caught-up'
      break drain
    }
    if (result.records >= budget) {
      result.stoppedReason = 'weekly-budget-reached'
      break drain
    }
    if (monthlyRemaining(store, client, config, now) <= 0) {
      result.stoppedReason = 'monthly-budget-spent'
      break drain
    }
    cursor = page.resume_cursor
  }

  result.expiredRemoved += store.purgeExpired()
  store.finishRun(runId, result, now)
  return result
}

/** Remove every job the database still holds that is not current. */
export function runPurge(store: JobStore, now: Date = new Date()): RunResult {
  const runId = store.startRun('purge', now)
  const result: RunResult = {
    kind: 'purge',
    records: 0,
    inserted: 0,
    duplicates: 0,
    expiredRemoved: store.purgeExpired(),
    stoppedReason: 'done',
  }
  store.finishRun(runId, result, now)
  return result
}
