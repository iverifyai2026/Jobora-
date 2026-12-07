import { CloudStore } from './cloudStore.ts'
import { loadConfig, requireApiKey } from './config.ts'
import { HeadcountClient } from './headcountClient.ts'
import type { IngestConfig } from './config.ts'
import { JobStore } from './store.ts'
import { monthKey, runBackfill, runPurge, runWeekly } from './sync.ts'

/**
 * Command line entry point.
 *
 *   node ingest/cli.ts backfill   # initial load, up to 50,000 new jobs
 *   node ingest/cli.ts weekly     # created + expired since the last run
 *   node ingest/cli.ts purge      # remove anything that is no longer current
 *   node ingest/cli.ts mirror     # copy the local database to Supabase
 *   node ingest/cli.ts status     # budget, stored rows and recent runs
 *
 * The API key is read from the environment only; it is never written to disk.
 * When `SUPABASE_DB_URL` is set, every write is also mirrored to Supabase, so
 * the 50,000 jobs do not exist only in this machine's SQLite file.
 */

const USAGE = `Jobora ingestion (Headcount Labs)

  node ingest/cli.ts backfill [--target=50000]
  node ingest/cli.ts weekly [--force]
  node ingest/cli.ts purge
  node ingest/cli.ts mirror
  node ingest/cli.ts status

Environment:
  HEADCOUNTLABS_API_KEY     required for backfill and weekly
  HEADCOUNTLABS_BASE_URL    default https://api.headcountlabs.com
  JOBORA_DB_PATH            default data/jobora.db
  JOBORA_MONTHLY_RECORDS    default 100000
  SUPABASE_DB_URL           Postgres URL; enables the Supabase mirror
`

function loadDotEnv(): void {
  try {
    process.loadEnvFile?.('.env')
  } catch {
    // No .env file: rely on the real environment (secrets, shell exports).
  }
}

function flagValue(args: string[], name: string): string | null {
  const withEquals = args.find((arg) => arg.startsWith(`--${name}=`))
  return withEquals ? withEquals.slice(name.length + 3) : null
}

function summary(result: { kind: string; records: number; inserted: number; duplicates: number; expiredRemoved: number; stoppedReason: string }): string {
  return [
    `${result.kind}: ${result.stoppedReason}`,
    `${result.records} records spent`,
    `${result.inserted} jobs stored`,
    `${result.duplicates} already known`,
    `${result.expiredRemoved} expired removed`,
  ].join(' · ')
}

async function printStatus(store: JobStore, config: IngestConfig, cloud: CloudStore | null): Promise<void> {
  const now = new Date()
  const month = monthKey(now)
  const stats = store.stats(month)
  const remaining = config.monthlyRecordLimit - stats.recordsThisMonth
  const backfilled = Number(store.getState('backfill.newJobs') ?? '0')

  console.log(`database         ${config.dbPath}`)
  console.log(`jobs stored      ${stats.total} (${stats.withCoordinates} on the map, ${stats.total - stats.withCoordinates} awaiting coordinates)`)
  console.log(`expired ids      ${stats.expiredTombstones} remembered so they are never re-fetched`)
  console.log(`records ${month}   ${stats.recordsThisMonth} of ${config.monthlyRecordLimit} (${remaining} left)`)
  console.log(`backfill         ${Math.min(backfilled, config.backfillTarget)} of ${config.backfillTarget}${store.getState('backfill.complete') ? ' complete' : ' in progress'}`)
  console.log(`weekly last run  ${store.lastRunAt('weekly') ?? 'never'}`)

  if (cloud) {
    try {
      const remote = await cloud.stats(month)
      const synced = remote.total === stats.total && remote.expiredTombstones === stats.expiredTombstones
      console.log(
        `cloud copy       ${remote.total} jobs (${remote.withCoordinates} on the map), ` +
          `${remote.expiredTombstones} expired ids, ${remote.recordsThisMonth} records this month` +
          `${synced ? ' · matches the local database' : ' · out of sync, run "mirror"'}`,
      )
    } catch (error) {
      console.log(`cloud copy       unreachable (${error instanceof Error ? error.message : String(error)})`)
    }
  } else {
    console.log('cloud copy       not configured (set SUPABASE_DB_URL to mirror every write)')
  }

  const runs = store.recentRuns(5)
  if (runs.length === 0) {
    console.log('no sync runs recorded yet')
    return
  }
  console.log('recent runs:')
  for (const run of runs) {
    console.log(
      `  #${String(run.id)} ${String(run.kind)} started ${String(run.started_at)} ` +
        `records=${String(run.records)} stored=${String(run.inserted)} expired=${String(run.expired_removed)} ` +
        `(${String(run.stopped_reason ?? 'running')})`,
    )
  }
}

async function main(): Promise<void> {
  loadDotEnv()
  const [, , command, ...rest] = process.argv
  if (!command || command === '--help' || command === '-h') {
    console.log(USAGE)
    return
  }

  const config = loadConfig()
  const store = new JobStore(config.dbPath)
  let cloud: CloudStore | null = null

  try {
    if (command === 'status') {
      if (config.supabaseDbUrl) cloud = new CloudStore(config.supabaseDbUrl)
      await printStatus(store, config, cloud)
      return
    }

    if (command === 'purge') {
      console.log(summary(runPurge(store)))
      return
    }

    if (command === 'mirror') {
      if (!config.supabaseDbUrl) {
        throw new Error(
          'SUPABASE_DB_URL is not set. Add it under Settings → Project settings → Secrets ' +
            '(or export it in the shell) to enable the Supabase mirror.',
        )
      }
      cloud = new CloudStore(config.supabaseDbUrl)
      await cloud.ensureSchema()
      console.log(`mirroring ${config.dbPath} to Supabase Postgres`)
      const report = await cloud.mirrorFrom(store, monthKey(new Date()), {
        log: (message) => console.log(`  ${message}`),
      })
      console.log(
        `copied ${report.jobsCopied} jobs · ${report.tombstonesCopied} expired ids · ${report.runsCopied} new runs`,
      )
      console.log(
        `cloud copy       ${report.cloud.total} jobs (${report.cloud.withCoordinates} on the map), ` +
          `${report.cloud.expiredTombstones} expired ids, ${report.cloud.recordsThisMonth} records this month`,
      )
      if (
        report.cloud.total !== report.local.total ||
        report.cloud.expiredTombstones !== report.local.expiredTombstones
      ) {
        console.error(
          `cloud copy does not match: local has ${report.local.total} jobs / ` +
            `${report.local.expiredTombstones} expired ids, cloud has ${report.cloud.total} / ` +
            `${report.cloud.expiredTombstones}. Rows tombstoned locally are skipped by design; ` +
            `anything else means the copy was interrupted — run "mirror" again.`,
        )
        process.exitCode = 1
      } else {
        console.log('cloud copy matches the local database')
      }
      return
    }

    if (command !== 'backfill' && command !== 'weekly') {
      console.error(`Unknown command "${command}".\n`)
      console.log(USAGE)
      process.exitCode = 2
      return
    }

    requireApiKey(config)
    const client = new HeadcountClient({
      apiKey: config.apiKey,
      baseUrl: config.baseUrl,
      minRequestIntervalMs: config.minRequestIntervalMs,
      log: (message) => console.log(`  ${message}`),
    })

    if (config.supabaseDbUrl) {
      cloud = new CloudStore(config.supabaseDbUrl)
      try {
        await cloud.ensureSchema()
      } catch (error) {
        throw new Error(
          `SUPABASE_DB_URL is set but the cloud database could not be reached: ` +
            `${error instanceof Error ? error.message : String(error)}`,
        )
      }
      store.attachMirror(cloud)
      console.log('mirroring every write to Supabase Postgres')
    }

    if (command === 'backfill') {
      const targetFlag = flagValue(rest, 'target')
      const target = targetFlag === null ? undefined : Number(targetFlag)
      if (target !== undefined && (!Number.isFinite(target) || target <= 0)) {
        throw new Error(`--target must be a positive number, got "${targetFlag}"`)
      }
      if (store.getState('backfill.complete') && target === undefined) {
        console.log('backfill already complete; use "weekly" for new jobs or --target to top up')
        return
      }
      console.log(summary(await runBackfill(store, client, config, { target, log: (message) => console.log(`  ${message}`) })))
    } else {
      const weekly = await runWeekly(store, client, config, {
        force: rest.includes('--force'),
        log: (message) => console.log(`  ${message}`),
      })
      console.log(summary(weekly))
    }
  } finally {
    await store.close()
    await cloud?.close()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
