/**
 * Runtime configuration for the Headcount Labs ingestion worker.
 *
 * The plan this service protects:
 *   - the account gets 100,000 returned records per UTC month,
 *   - the first ingest stops at 50,000 stored jobs,
 *   - every later weekly ingest stores at most 20,000,
 *   - expired jobs and jobs already stored are never written again.
 */

export const DEFAULT_MONTHLY_RECORDS = 100_000
export const DEFAULT_BACKFILL_TARGET = 50_000
export const DEFAULT_WEEKLY_TARGET = 20_000

/** Fields requested per job. `description` is deliberately left out: it is by far
 * the largest field and the map never renders it. Records are charged per job,
 * not per field, so this only saves bandwidth. */
export const DEFAULT_JOB_FIELDS = [
  'currentness',
  'stale',
  'company_id',
  'employer_name',
  'title',
  'work_arrangement',
  'locations',
  'job_first_seen_at',
  'curated_at',
  'job_updated_at',
  'postings',
].join(',')

export type IngestConfig = {
  apiKey: string
  baseUrl: string
  dbPath: string
  /** Supabase Postgres connection string; empty when only the local file is used. */
  supabaseDbUrl: string
  monthlyRecordLimit: number
  backfillTarget: number
  weeklyTarget: number
  pageSize: number
  changesPageSize: number
  weeklyIntervalDays: number
  minRequestIntervalMs: number
  fields: string
}

function int(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : fallback
}

function nonNegative(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : fallback
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): IngestConfig {
  return {
    apiKey: (env.HEADCOUNTLABS_API_KEY ?? '').trim(),
    baseUrl: (env.HEADCOUNTLABS_BASE_URL ?? 'https://api.headcountlabs.com').trim(),
    dbPath: (env.JOBORA_DB_PATH ?? 'data/jobora.db').trim(),
    supabaseDbUrl: (env.SUPABASE_DB_URL ?? '').trim(),
    monthlyRecordLimit: int(env.JOBORA_MONTHLY_RECORDS, DEFAULT_MONTHLY_RECORDS),
    backfillTarget: int(env.JOBORA_BACKFILL_TARGET, DEFAULT_BACKFILL_TARGET),
    weeklyTarget: int(env.JOBORA_WEEKLY_TARGET, DEFAULT_WEEKLY_TARGET),
    // The API caps a page at 250 jobs (1,000 for the changes feed).
    pageSize: Math.min(250, int(env.JOBORA_PAGE_SIZE, 250)),
    changesPageSize: Math.min(1_000, int(env.JOBORA_CHANGES_PAGE_SIZE, 1_000)),
    weeklyIntervalDays: int(env.JOBORA_WEEKLY_INTERVAL_DAYS, 7),
    // A free key allows 1 request per second; stay just under it.
    minRequestIntervalMs: nonNegative(env.JOBORA_REQUEST_INTERVAL_MS, 1_100),
    fields: (env.HEADCOUNT_FIELDS ?? DEFAULT_JOB_FIELDS).trim(),
  }
}

/** Throws a readable error when the secret has not been configured. */
export function requireApiKey(config: IngestConfig): void {
  if (!config.apiKey) {
    throw new Error(
      'HEADCOUNTLABS_API_KEY is not set. Add it under Settings → Project settings → Secrets ' +
        '(or export it in the shell); never commit it to the repository.',
    )
  }
}
