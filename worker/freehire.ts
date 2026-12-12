import type { Env } from './supabase'
import { rpc } from './supabase'
import {
  FREEHIRE_BACKFILL_TARGET,
  runFreehirePlan,
} from '../ingest/freehireSync'
import type {
  FreehireMode,
  FreehireReport,
  FreehireRow,
  FreehireStore,
  FreehireWriteInput,
  FreehireWriteResult,
} from '../ingest/freehireSync'

/**
 * freehire -> Supabase, run from the Worker.
 *
 * The plan itself lives in `ingest/freehireSync.ts`; this file only supplies the
 * RPC writer. The counters live in `jobora.sync_state`, so a run that is
 * restarted can never store more than the day's 100 or the 10,000 backfill.
 */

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

function store(env: Env): FreehireStore {
  return {
    async read(day) {
      const state = await rpc<ReadResult>(env, 'jobora_api_freehire_read', { p_day: day })
      return {
        dayInserted: Number(state?.dayInserted ?? 0),
        backfillInserted: Number(state?.backfillInserted ?? 0),
        backfillTarget: Number(state?.backfillTarget ?? FREEHIRE_BACKFILL_TARGET),
      }
    },

    async write(rows: FreehireRow[], input: FreehireWriteInput): Promise<FreehireWriteResult> {
      const result = await rpc<WriteResult>(
        env,
        'jobora_api_freehire_write',
        {
          p_rows: rows,
          p_day: input.day,
          p_daily_limit: input.dailyLimit,
          p_mode: input.mode,
          p_budget: input.budget,
          p_fetched_at: input.fetchedAt,
        },
        // A write must not retry on its own: a timeout can mean it committed.
        { retries: 0, timeoutMs: 30_000 },
      )
      return {
        inserted: Number(result?.inserted ?? 0),
        candidates: Number(result?.candidates ?? 0),
        skipped: Number(result?.skipped ?? 0),
        dayInserted: Number(result?.dayInserted ?? 0),
        backfillInserted: Number(result?.backfillInserted ?? 0),
      }
    },

    async log(run) {
      return rpc(env, 'jobora_api_freehire_log', {
        p_kind: run.kind,
        p_started: run.startedAt,
        p_records: run.records,
        p_inserted: run.inserted,
        p_skipped: run.skipped,
        p_reason: run.reason,
      })
    },

    async lock(owner) {
      return rpc<boolean>(env, 'jobora_api_freehire_lock', { p_owner: owner, p_ttl_seconds: 900 }, { retries: 0 })
    },

    async unlock(owner) {
      return rpc(env, 'jobora_api_freehire_unlock', { p_owner: owner }, { retries: 0 })
    },
  }
}

export async function runFreehireSync(
  env: Env,
  options: { mode?: FreehireMode; budget?: number; maxPages?: number } = {},
): Promise<FreehireReport> {
  const apiKey = (env.FREEHIRE_API_KEY ?? '').trim()
  if (!apiKey) throw new Error('FREEHIRE_API_KEY is not configured')

  return runFreehirePlan({
    apiKey,
    mode: options.mode ?? 'daily',
    store: store(env),
    budget: options.budget,
    maxPages: options.maxPages,
  })
}
