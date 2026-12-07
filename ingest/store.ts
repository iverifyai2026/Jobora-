import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/**
 * The local job database.
 *
 * One SQLite file holds the map's jobs, a tombstone for every job Headcount Labs
 * reported as expired, the record ledger that keeps spending under the monthly
 * allowance, and the cursors the incremental sync resumes from. Nothing here
 * calls the network, so it can be exercised on its own.
 */

export type JobRow = {
  jobId: string
  title: string | null
  employer: string | null
  city: string | null
  region: string | null
  country: string | null
  lat: number | null
  lng: number | null
  workArrangement: string | null
  employmentType: string | null
  payMin: number | null
  payMax: number | null
  payCurrency: string | null
  payInterval: string | null
  applyUrl: string | null
  postingUrl: string | null
  currentness: string
  stale: boolean
  postedAt: string | null
  firstSeenAt: string | null
  updatedAt: string | null
  fetchedAt: string
  payload: string
}

export type InsertResult = { inserted: number; duplicates: number }

export type StoreStats = {
  total: number
  withCoordinates: number
  expiredTombstones: number
  recordsThisMonth: number
}

export type RunResult = {
  kind: 'backfill' | 'weekly' | 'purge'
  records: number
  inserted: number
  duplicates: number
  expiredRemoved: number
  stoppedReason: string
}

export type MirrorRun = {
  kind: string
  startedAt: string
  finishedAt: string
  records: number
  inserted: number
  duplicates: number
  expiredRemoved: number
  stoppedReason: string
}

/**
 * A durable second copy of the database (Supabase Postgres).
 *
 * The local SQLite file stays the source of truth for a run; every write it
 * makes is replayed to the mirror in order. The mirror enforces the same two
 * rules itself — a tombstoned job id is rejected on insert, and expiry deletes
 * the row in the transaction that records the tombstone.
 */
export type Mirror = {
  insertJobs(rows: JobRow[]): Promise<void>
  deleteExpiredJobs(jobIds: string[], expiredAt: string): Promise<void>
  purgeExpired(now: string): Promise<void>
  addRecords(month: string, count: number, at: string): Promise<void>
  reconcileMonth(month: string, used: number, at: string): Promise<void>
  setState(key: string, value: string | null, at: string): Promise<void>
  recordRun(run: MirrorRun): Promise<void>
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS jobs (
  job_id TEXT PRIMARY KEY,
  title TEXT,
  employer TEXT,
  city TEXT,
  region TEXT,
  country TEXT,
  lat REAL,
  lng REAL,
  work_arrangement TEXT,
  employment_type TEXT,
  pay_min REAL,
  pay_max REAL,
  pay_currency TEXT,
  pay_interval TEXT,
  apply_url TEXT,
  posting_url TEXT,
  currentness TEXT NOT NULL,
  stale INTEGER NOT NULL DEFAULT 0,
  posted_at TEXT,
  first_seen_at TEXT,
  updated_at TEXT,
  fetched_at TEXT NOT NULL,
  expired_at TEXT,
  payload TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS jobs_geo ON jobs (lat, lng);
CREATE INDEX IF NOT EXISTS jobs_country ON jobs (country);
CREATE INDEX IF NOT EXISTS jobs_expired ON jobs (expired_at);

CREATE TABLE IF NOT EXISTS expired_jobs (
  job_id TEXT PRIMARY KEY,
  expired_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS quota_ledger (
  month TEXT PRIMARY KEY,
  records INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_state (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  records INTEGER NOT NULL DEFAULT 0,
  inserted INTEGER NOT NULL DEFAULT 0,
  duplicates INTEGER NOT NULL DEFAULT 0,
  expired_removed INTEGER NOT NULL DEFAULT 0,
  stopped_reason TEXT
);
`

const INSERT_JOB = `
INSERT OR IGNORE INTO jobs (
  job_id, title, employer, city, region, country, lat, lng,
  work_arrangement, employment_type, pay_min, pay_max, pay_currency, pay_interval,
  apply_url, posting_url, currentness, stale, posted_at, first_seen_at, updated_at,
  fetched_at, payload
)
SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
WHERE NOT EXISTS (SELECT 1 FROM expired_jobs WHERE job_id = ?)
`

function num(row: Record<string, unknown> | undefined, key: string, fallback = 0): number {
  const value = row?.[key]
  return typeof value === 'number' ? value : typeof value === 'bigint' ? Number(value) : fallback
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' ? value : null
}

function toJobRow(row: Record<string, unknown>): JobRow {
  return {
    jobId: String(row.job_id),
    title: text(row.title),
    employer: text(row.employer),
    city: text(row.city),
    region: text(row.region),
    country: text(row.country),
    lat: numberOrNull(row.lat),
    lng: numberOrNull(row.lng),
    workArrangement: text(row.work_arrangement),
    employmentType: text(row.employment_type),
    payMin: numberOrNull(row.pay_min),
    payMax: numberOrNull(row.pay_max),
    payCurrency: text(row.pay_currency),
    payInterval: text(row.pay_interval),
    applyUrl: text(row.apply_url),
    postingUrl: text(row.posting_url),
    currentness: String(row.currentness ?? 'current'),
    stale: row.stale === true || Number(row.stale) === 1,
    postedAt: text(row.posted_at),
    firstSeenAt: text(row.first_seen_at),
    updatedAt: text(row.updated_at),
    fetchedAt: String(row.fetched_at),
    payload: '',
  }
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

export class JobStore {
  private db: DatabaseSync
  private mirror: Mirror | null = null
  private pending: Array<(mirror: Mirror) => Promise<void>> = []
  private runStarts = new Map<number, string>()

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true })
    this.db = new DatabaseSync(dbPath)
    this.db.exec('PRAGMA journal_mode = WAL')
    this.db.exec(SCHEMA)
  }

  /** Replay every write made from now on to the mirror, in order. */
  attachMirror(mirror: Mirror): void {
    this.mirror = mirror
  }

  get mirrorAttached(): boolean {
    return this.mirror !== null
  }

  private enqueue(step: (mirror: Mirror) => Promise<void>): void {
    if (this.mirror) this.pending.push(step)
  }

  /**
   * Apply the queued cloud writes. The first failure is rethrown so a sync run
   * stops loudly; re-running `mirror` repairs anything it missed.
   */
  async flushMirror(): Promise<void> {
    const mirror = this.mirror
    if (!mirror) return
    while (this.pending.length > 0) {
      const step = this.pending.shift()
      if (step) await step(mirror)
    }
  }

  /**
   * Insert jobs that are neither stored nor tombstoned. Returns how many landed
   * and how many were skipped because they were already known.
   */
  insertNewJobs(rows: JobRow[]): InsertResult {
    if (rows.length === 0) return { inserted: 0, duplicates: 0 }
    const statement = this.db.prepare(INSERT_JOB)
    let inserted = 0
    this.db.exec('BEGIN')
    try {
      for (const row of rows) {
        const result = statement.run(
          row.jobId,
          row.title,
          row.employer,
          row.city,
          row.region,
          row.country,
          row.lat,
          row.lng,
          row.workArrangement,
          row.employmentType,
          row.payMin,
          row.payMax,
          row.payCurrency,
          row.payInterval,
          row.applyUrl,
          row.postingUrl,
          row.currentness,
          row.stale ? 1 : 0,
          row.postedAt,
          row.firstSeenAt,
          row.updatedAt,
          row.fetchedAt,
          row.payload,
          row.jobId,
        )
        if (Number(result.changes) > 0) inserted += 1
      }
      this.db.exec('COMMIT')
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
    if (rows.length > 0) this.enqueue((mirror) => mirror.insertJobs(rows))
    return { inserted, duplicates: rows.length - inserted }
  }

  /**
   * Remove jobs that the API reported as expired and remember their IDs, so a
   * later page or run can never write them back.
   */
  deleteExpiredJobs(jobIds: string[], expiredAt: string): number {
    if (jobIds.length === 0) return 0
    const tombstone = this.db.prepare('INSERT OR IGNORE INTO expired_jobs (job_id, expired_at) VALUES (?, ?)')
    let removed = 0
    for (const batch of chunk(jobIds, 400)) {
      const placeholders = batch.map(() => '?').join(',')
      const statement = this.db.prepare(`DELETE FROM jobs WHERE job_id IN (${placeholders})`)
      this.db.exec('BEGIN')
      try {
        removed += Number(statement.run(...batch).changes)
        for (const id of batch) tombstone.run(id, expiredAt)
        this.db.exec('COMMIT')
      } catch (error) {
        this.db.exec('ROLLBACK')
        throw error
      }
    }
    this.enqueue((mirror) => mirror.deleteExpiredJobs(jobIds, expiredAt))
    return removed
  }

  /** Safety net: drop anything marked expired or no longer current. */
  purgeExpired(now: Date = new Date()): number {
    const result = this.db.prepare("DELETE FROM jobs WHERE expired_at IS NOT NULL OR currentness <> 'current'").run()
    const removed = Number(result.changes)
    this.enqueue((mirror) => mirror.purgeExpired(now.toISOString()))
    return removed
  }

  recordsForMonth(month: string): number {
    const row = this.db.prepare('SELECT records FROM quota_ledger WHERE month = ?').get(month)
    return num(row as Record<string, unknown> | undefined, 'records')
  }

  /** Charge records this process spent, against the UTC month. */
  addRecords(month: string, count: number, now: Date = new Date()): void {
    if (count <= 0) return
    this.db
      .prepare(
        `INSERT INTO quota_ledger (month, records, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (month) DO UPDATE SET records = records + excluded.records, updated_at = excluded.updated_at`,
      )
      .run(month, count, now.toISOString())
    this.enqueue((mirror) => mirror.addRecords(month, count, now.toISOString()))
  }

  /**
   * Take the API's own monthly usage figure when it is higher than the local
   * count, so keys shared with other tools cannot silently overspend.
   */
  reconcileMonth(month: string, used: number, now: Date = new Date()): void {
    if (!Number.isFinite(used) || used <= this.recordsForMonth(month)) return
    this.db
      .prepare(
        `INSERT INTO quota_ledger (month, records, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (month) DO UPDATE SET records = MAX(records, excluded.records), updated_at = excluded.updated_at`,
      )
      .run(month, Math.floor(used), now.toISOString())
    this.enqueue((mirror) => mirror.reconcileMonth(month, Math.floor(used), now.toISOString()))
  }

  getState(key: string): string | null {
    const row = this.db.prepare('SELECT value FROM sync_state WHERE key = ?').get(key) as
      | { value?: unknown }
      | undefined
    return typeof row?.value === 'string' ? row.value : null
  }

  setState(key: string, value: string, now: Date = new Date()): void {
    this.db
      .prepare(
        `INSERT INTO sync_state (key, value, updated_at) VALUES (?, ?, ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      )
      .run(key, value, now.toISOString())
    this.enqueue((mirror) => mirror.setState(key, value, now.toISOString()))
  }

  clearState(key: string, now: Date = new Date()): void {
    this.db.prepare('DELETE FROM sync_state WHERE key = ?').run(key)
    this.enqueue((mirror) => mirror.setState(key, null, now.toISOString()))
  }

  startRun(kind: string, now: Date = new Date()): number {
    const startedAt = now.toISOString()
    const result = this.db
      .prepare('INSERT INTO sync_runs (kind, started_at, records, inserted, duplicates, expired_removed) VALUES (?, ?, 0, 0, 0, 0)')
      .run(kind, startedAt)
    const id = Number(result.lastInsertRowid)
    this.runStarts.set(id, startedAt)
    return id
  }

  finishRun(id: number, result: RunResult, now: Date = new Date()): void {
    this.db
      .prepare(
        `UPDATE sync_runs SET finished_at = ?, records = ?, inserted = ?, duplicates = ?,
         expired_removed = ?, stopped_reason = ? WHERE id = ?`,
      )
      .run(now.toISOString(), result.records, result.inserted, result.duplicates, result.expiredRemoved, result.stoppedReason, id)
    const startedAt = this.runStarts.get(id) ?? now.toISOString()
    this.runStarts.delete(id)
    this.enqueue((mirror) =>
      mirror.recordRun({
        kind: result.kind,
        startedAt,
        finishedAt: now.toISOString(),
        records: result.records,
        inserted: result.inserted,
        duplicates: result.duplicates,
        expiredRemoved: result.expiredRemoved,
        stoppedReason: result.stoppedReason,
      }),
    )
  }

  lastRunAt(kind: string): string | null {
    const row = this.db
      .prepare('SELECT started_at FROM sync_runs WHERE kind = ? AND finished_at IS NOT NULL ORDER BY id DESC LIMIT 1')
      .get(kind) as { started_at?: unknown } | undefined
    return typeof row?.started_at === 'string' ? row.started_at : null
  }

  recentRuns(limit = 5): Array<Record<string, unknown>> {
    return this.db.prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT ?').all(limit) as Array<Record<string, unknown>>
  }

  /** One page of stored jobs in stable rowid order, for a full cloud copy. */
  jobBatch(afterRowId: number, limit: number): { rows: JobRow[]; lastRowId: number } {
    const rows = this.db
      .prepare('SELECT rowid AS _rowid, * FROM jobs WHERE rowid > ? ORDER BY rowid LIMIT ?')
      .all(afterRowId, limit) as Array<Record<string, unknown>>
    const lastRowId = rows.length > 0 ? Number(rows[rows.length - 1]._rowid) : afterRowId
    return { rows: rows.map(toJobRow), lastRowId }
  }

  tombstones(): Array<{ jobId: string; expiredAt: string }> {
    const rows = this.db.prepare('SELECT job_id, expired_at FROM expired_jobs').all() as Array<Record<string, unknown>>
    return rows
      .filter((row) => typeof row.job_id === 'string' && typeof row.expired_at === 'string')
      .map((row) => ({ jobId: row.job_id as string, expiredAt: row.expired_at as string }))
  }

  ledger(): Array<{ month: string; records: number; updatedAt: string }> {
    const rows = this.db.prepare('SELECT month, records, updated_at FROM quota_ledger').all() as Array<Record<string, unknown>>
    return rows.map((row) => ({
      month: String(row.month),
      records: num(row, 'records'),
      updatedAt: String(row.updated_at),
    }))
  }

  stateEntries(): Array<{ key: string; value: string; updatedAt: string }> {
    const rows = this.db.prepare('SELECT key, value, updated_at FROM sync_state').all() as Array<Record<string, unknown>>
    return rows.map((row) => ({
      key: String(row.key),
      value: String(row.value),
      updatedAt: String(row.updated_at),
    }))
  }

  runs(): Array<{
    kind: string
    startedAt: string
    finishedAt: string | null
    records: number
    inserted: number
    duplicates: number
    expiredRemoved: number
    stoppedReason: string | null
  }> {
    const rows = this.db
      .prepare('SELECT kind, started_at, finished_at, records, inserted, duplicates, expired_removed, stopped_reason FROM sync_runs ORDER BY id')
      .all() as Array<Record<string, unknown>>
    return rows.map((row) => ({
      kind: String(row.kind),
      startedAt: String(row.started_at),
      finishedAt: row.finished_at === null ? null : String(row.finished_at),
      records: num(row, 'records'),
      inserted: num(row, 'inserted'),
      duplicates: num(row, 'duplicates'),
      expiredRemoved: num(row, 'expired_removed'),
      stoppedReason: row.stopped_reason === null ? null : String(row.stopped_reason),
    }))
  }

  stats(month: string): StoreStats {
    const total = num(this.db.prepare('SELECT COUNT(*) AS c FROM jobs').get() as Record<string, unknown>, 'c')
    const withCoordinates = num(
      this.db.prepare('SELECT COUNT(*) AS c FROM jobs WHERE lat IS NOT NULL AND lng IS NOT NULL').get() as Record<string, unknown>,
      'c',
    )
    const expiredTombstones = num(
      this.db.prepare('SELECT COUNT(*) AS c FROM expired_jobs').get() as Record<string, unknown>,
      'c',
    )
    return { total, withCoordinates, expiredTombstones, recordsThisMonth: this.recordsForMonth(month) }
  }

  /** Flush any queued cloud writes, then close the database. */
  async close(): Promise<void> {
    await this.flushMirror()
    this.db.close()
  }
}
