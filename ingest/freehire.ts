import {
  FREEHIRE_BACKFILL_TARGET,
  FREEHIRE_CLOSE_INTERVAL_MS,
  FREEHIRE_CLOSE_MAX_PAGES,
  FREEHIRE_DAILY_LIMIT,
  runFreehireClosePlan,
  runFreehirePlan,
} from './freehireSync.ts'
import type {
  FreehireLifecycleStore,
  FreehireStore,
  FreehireWriteInput,
} from './freehireSync.ts'
import { rpc } from '../worker/supabase.ts'

/**
 * Local runner for the freehire feed.
 *
 *   node ingest/freehire.ts backfill [--target=10000] [--pages=260]
 *   node ingest/freehire.ts daily [--limit=100] [--pages=8]
 *   node ingest/freehire.ts close [--pages=10]
 *   node ingest/freehire.ts status
 *
 * It calls the same Supabase RPC functions the Worker's cron uses, so the
 * 10,000-job first load and the daily 100 share one set of counters. The API
 * key and the service key are read from the environment only.
 */

const USAGE = `Jobora ingestion (freehire)

  node ingest/freehire.ts backfill [--target=10000] [--pages=260]
  node ingest/freehire.ts daily [--limit=100] [--pages=8]
  node ingest/freehire.ts close [--pages=10]
  node ingest/freehire.ts status

Free jobs are stored only when the same employer and title is not already in
the database from Headcount Labs. Priority: remote startups, other remote
roles, then startups that are not remote. The close command follows the
freehire change feed and removes the postings that closed.

Environment:
  FREEHIRE_API_KEY              required for backfill, daily and close
  SUPABASE_URL                  project URL, or the Postgres URL it can be derived from
  SUPABASE_HTTPS_URL            explicit project URL, if SUPABASE_URL is a Postgres URL
  SUPABASE_SERVICE_ROLE_KEY     server-side key
`

function loadEnvFiles(): void {
  for (const file of ['.env', '.env.local']) {
    try {
      process.loadEnvFile?.(file)
    } catch {
      // The variable may come from the real environment instead.
    }
  }
}

function flagValue(args: string[], name: string): string | null {
  const found = args.find((arg) => arg.startsWith(`--${name}=`))
  return found ? found.slice(name.length + 3) : null
}

function positive(value: string | null, fallback: number): number {
  if (value === null) return fallback
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

/** The project URL, derived from the Postgres URL when that is what is set. */
function projectUrl(): string {
  const explicit = (process.env.SUPABASE_HTTPS_URL ?? '').trim().replace(/\/+$/, '')
  if (explicit.startsWith('https://')) return explicit

  const raw = (process.env.SUPABASE_URL ?? '').trim()
  if (raw.startsWith('https://')) return raw.replace(/\/+$/, '')

  try {
    const ref = new URL(raw).username.split('.')[1] ?? ''
    if (/^[a-z]{20}$/.test(ref)) return `https://${ref}.supabase.co`
  } catch {
    // Fall through to the message below.
  }

  throw new Error(
    'SUPABASE_URL is not configured as an https project URL or a Postgres URL. ' +
      'Set SUPABASE_HTTPS_URL to https://<project-ref>.supabase.co.',
  )
}

type RpcEnv = Parameters<typeof rpc>[0]

function buildEnv(): RpcEnv {
  return {
    SUPABASE_URL: projectUrl(),
    SUPABASE_SERVICE_ROLE_KEY: (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim(),
    FREEHIRE_API_KEY: (process.env.FREEHIRE_API_KEY ?? '').trim(),
  } as unknown as RpcEnv
}

function store(env: RpcEnv): FreehireStore {
  return {
    async read(day) {
      const state = await rpc<{ dayInserted?: number; backfillInserted?: number; backfillTarget?: number }>(
        env,
        'jobora_api_freehire_read',
        { p_day: day },
      )
      return {
        dayInserted: Number(state?.dayInserted ?? 0),
        backfillInserted: Number(state?.backfillInserted ?? 0),
        backfillTarget: Number(state?.backfillTarget ?? FREEHIRE_BACKFILL_TARGET),
      }
    },

    async write(rows, input: FreehireWriteInput) {
      const result = await rpc<{
        inserted?: number
        candidates?: number
        skipped?: number
        dayInserted?: number
        backfillInserted?: number
      }>(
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

/** The writer the close run needs: a stored cursor and one close call. */
function lifecycleStore(env: RpcEnv): FreehireLifecycleStore {
  return {
    async readCursor() {
      const state = await rpc<{
        cursor?: string | null
        since?: string | null
        mirrorSince?: string | null
      }>(env, 'jobora_api_freehire_changes_read')
      return {
        cursor: typeof state?.cursor === 'string' ? state.cursor : null,
        since: typeof state?.since === 'string' ? state.since : null,
        mirrorSince: typeof state?.mirrorSince === 'string' ? state.mirrorSince : null,
      }
    },

    async close(input) {
      const result = await rpc<{ removed?: number; reopened?: number; cursor?: string | null }>(
        env,
        'jobora_api_freehire_close',
        {
          p_closed_ids: input.closedIds,
          p_reopened_ids: input.reopenedIds,
          p_closed_at: input.closedAt,
          p_cursor: input.cursor,
        },
        { retries: 0, timeoutMs: 30_000 },
      )
      return {
        removed: Number(result?.removed ?? 0),
        reopened: Number(result?.reopened ?? 0),
        cursor: typeof result?.cursor === 'string' ? result.cursor : null,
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
  }
}

async function printStatus(env: RpcEnv, apiKey: string): Promise<void> {
  const day = new Date().toISOString().slice(0, 10)
  const state = await rpc<{
    dayInserted?: number
    backfillInserted?: number
    backfillTarget?: number
    lastRun?: Record<string, unknown> | null
  }>(env, 'jobora_api_freehire_read', { p_day: day })
  const health = await rpc<{ jobs?: number }>(env, 'jobora_api_health')
  const changes = await rpc<{ cursor?: string | null; movedAt?: string | null }>(
    env,
    'jobora_api_freehire_changes_read',
  )

  console.log(`jobs in database  ${Number(health?.jobs ?? 0)}`)
  console.log(`freehire today    ${Number(state?.dayInserted ?? 0)} of ${FREEHIRE_DAILY_LIMIT} (${day} UTC)`)
  console.log(
    `freehire backfill ${Number(state?.backfillInserted ?? 0)} of ` +
      `${Number(state?.backfillTarget ?? FREEHIRE_BACKFILL_TARGET)}`,
  )
  console.log(`api key           ${apiKey ? 'set' : 'not set'}`)
  console.log(
    `close cursor      ${typeof changes?.cursor === 'string' && changes.cursor ? 'stored' : 'not started'}` +
      (typeof changes?.movedAt === 'string' && changes.movedAt ? ` (moved ${changes.movedAt})` : ''),
  )
  const last = state?.lastRun
  if (last) console.log(`last run          ${JSON.stringify(last)}`)
}

async function main(): Promise<void> {
  loadEnvFiles()
  const [, , command, ...rest] = process.argv
  if (!command || command === '--help' || command === '-h') {
    console.log(USAGE)
    return
  }

  const env = buildEnv()
  const apiKey = (process.env.FREEHIRE_API_KEY ?? '').trim()

  if (command === 'status') {
    await printStatus(env, apiKey)
    return
  }

  if (command !== 'backfill' && command !== 'daily' && command !== 'close') {
    console.error(`Unknown command "${command}".\n`)
    console.log(USAGE)
    process.exitCode = 2
    return
  }

  if (!apiKey) {
    throw new Error(
      'FREEHIRE_API_KEY is not set. Add it under Settings → Project settings → Secrets ' +
        '(or export it in the shell); never commit it to the repository.',
    )
  }

  const pages = positive(flagValue(rest, 'pages'), 0)
  const limitFlag = positive(flagValue(rest, 'limit'), 0)
  const targetFlag = positive(flagValue(rest, 'target'), 0)

  if (command === 'close') {
    const closed = await runFreehireClosePlan({
      apiKey,
      store: lifecycleStore(env),
      maxPages: pages || FREEHIRE_CLOSE_MAX_PAGES,
      intervalMs: FREEHIRE_CLOSE_INTERVAL_MS,
      sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    })
    console.log(
      `close: ${closed.stoppedReason} · ${closed.removed} removed · ${closed.closed} closed · ` +
        `${closed.reopened} reopened · ${closed.changes} changes from ${closed.pages} pages`,
    )
    return
  }

  const mode = command === 'backfill' ? 'backfill' : 'daily'

  const report = await runFreehirePlan({
    apiKey,
    mode,
    store: store(env),
    budget: mode === 'backfill' ? targetFlag || undefined : limitFlag || undefined,
    maxPages: mode === 'backfill' ? pages || 260 : pages || 8,
    intervalMs: 600,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  })

  console.log(
    `${report.mode}: ${report.stoppedReason} · ${report.inserted} stored · ` +
      `${report.skipped} skipped · ${report.records} records from ${report.pages} pages`,
  )
  console.log(
    `today ${report.dayInserted}/${FREEHIRE_DAILY_LIMIT} · ` +
      `backfill ${report.backfillInserted}/${report.backfillTarget}`,
  )
  if (report.stoppedReason === 'page-cap') {
    console.log('page cap reached; run the same command again to continue')
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
