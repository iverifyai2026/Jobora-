import type { Env } from './supabase'
import { rpc } from './supabase'
import {
  JOBDATA_DAILY_LIMIT,
  runJobDataPlan,
} from '../ingest/jobdataSync'
import type {
  JobDataMode,
  JobDataReport,
  JobDataRunLog,
  JobDataState,
  JobDataStore,
  JobDataWriteInput,
  JobDataWriteResult,
} from '../ingest/jobdataSync'

/**
 * jobdata (jobdataapi.com) -> Supabase, run from the Worker.
 *
 * The plan itself lives in `ingest/jobdataSync.ts`; this file only supplies the
 * RPC writer and the short-lived lock. The counters live in `jobora.sync_state`
 * so the 100,000-row backfill and the daily top-up cannot overspend or repeat.
 */

const LOCK_TTL_SECONDS = 900

type ReadResult = {
  dayInserted?: number
  backfillInserted?: number
  backfillTarget?: number
}

type WriteResult = {
  inserted?: number
  candidates?: number
  skipped?: number
  dayInserted?: number
  backfillInserted?: number
}

function store(env: Env): JobDataStore {
  return {
    async read(day): Promise<JobDataState> {
      const state = await rpc<ReadResult>(env, 'jobora_api_jobdata_read', { p_day: day })
      return {
        dayInserted: Number(state?.dayInserted ?? 0),
        backfillInserted: Number(state?.backfillInserted ?? 0),
        backfillTarget: Number(state?.backfillTarget ?? 100_000),
      }
    },

    async write(rows, input: JobDataWriteInput): Promise<JobDataWriteResult> {
      const result = await rpc<WriteResult>(
        env,
        'jobora_api_jobdata_write',
        {
          p_rows: rows,
          p_day: input.day,
          p_daily_limit: input.dailyLimit,
          p_mode: input.mode,
          p_budget: input.budget,
          p_fetched_at: input.fetchedAt,
        },
        // A write must not retry on its own: a timeout can mean it committed.
        { retries: 0, timeoutMs: 60_000 },
      )
      return {
        inserted: Number(result?.inserted ?? 0),
        candidates: Number(result?.candidates ?? 0),
        skipped: Number(result?.skipped ?? 0),
        dayInserted: Number(result?.dayInserted ?? 0),
        backfillInserted: Number(result?.backfillInserted ?? 0),
      }
    },

    async log(run: JobDataRunLog) {
      return rpc(env, 'jobora_api_jobdata_log', {
        p_kind: run.kind,
        p_started: run.startedAt,
        p_records: run.records,
        p_inserted: run.inserted,
        p_skipped: run.skipped,
        p_reason: run.reason,
      })
    },
  }
}

export type JobDataSyncOptions = {
  mode?: JobDataMode
  budget?: number
  maxPages?: number
  pageSize?: number
}

export type JobDataSyncResult = JobDataReport | { mode: JobDataMode; stoppedReason: string; alreadyRunning: true }

/** Accept a raw key, or one pasted with quotes or an auth prefix. */
function apiKeyValue(env: Env): string {
  let key = (env.JOB_DATA ?? '').trim()
  key = key.replace(/^["']|["']$/g, '').trim()
  key = key.replace(/^(?:Authorization:\s*)?Api-Key\s+/i, '').trim()
  key = key.replace(/^Bearer\s+/i, '').trim()
  return key
}

export async function runJobDataSync(env: Env, options: JobDataSyncOptions = {}): Promise<JobDataSyncResult> {
  const apiKey = apiKeyValue(env)
  if (!apiKey) throw new Error('JOB_DATA is not configured')

  const mode = options.mode ?? 'daily'
  const owner = crypto.randomUUID()
  const acquired = await rpc<boolean>(
    env,
    'jobora_api_jobdata_lock',
    { p_owner: owner, p_ttl_seconds: LOCK_TTL_SECONDS },
    { retries: 0 },
  )
  if (acquired !== true) return { mode, stoppedReason: 'already-running', alreadyRunning: true }

  const startedAt = new Date().toISOString()
  try {
    const report = await runJobDataPlan({
      apiKey,
      mode,
      store: store(env),
      budget: options.budget,
      maxPages: options.maxPages,
      pageSize: options.pageSize,
    })

    await store(env)
      .log({
        kind: mode === 'backfill' ? 'jobdata-backfill' : 'jobdata-daily',
        startedAt,
        records: report.records,
        inserted: report.inserted,
        skipped: report.skipped,
        reason: report.stoppedReason,
      })
      .catch((error) => {
        console.error('[jobora-jobdata] could not record the run', error instanceof Error ? error.message : 'unknown error')
      })

    return report
  } finally {
    await rpc(env, 'jobora_api_jobdata_unlock', { p_owner: owner }, { retries: 0 }).catch((error) => {
      console.error('[jobora-jobdata] could not release the lock', error instanceof Error ? error.message : 'unknown error')
    })
  }
}

/** Read the stored jobdata counters and count. */
export async function readJobDataStatus(env: Env): Promise<Record<string, unknown>> {
  const day = new Date().toISOString().slice(0, 10)
  const state = await rpc<Record<string, unknown>>(env, 'jobora_api_jobdata_read', { p_day: day })
  const raw = (env.JOB_DATA ?? '').trim()
  const key = apiKeyValue(env)
  return {
    ...state,
    dailyLimit: JOBDATA_DAILY_LIMIT,
    configured: Boolean(key),
    // Shape of the configured value only; the value itself is never returned.
    keyInfo: {
      length: raw.length,
      isUrl: /^https?:\/\//i.test(raw),
      quoted: /^["']/.test(raw),
      hasWhitespace: /\s/.test(raw),
      hasAuthPrefix: /^(?:Authorization:\s*)?(?:Api-Key|Bearer)\s+/i.test(raw),
    },
  }
}
