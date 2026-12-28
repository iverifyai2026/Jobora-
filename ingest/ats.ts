/**
 * ATS board ingestion: reads active companies from Supabase `companies_to_track`
 * and stores their open jobs from public ATS boards into Supabase `jobs`.
 *
 *   node ingest/ats.ts run [--group=1] [--size=150] [--dry-run]
 *   node ingest/ats.ts run --all [--size=150] [--start=1] [--dry-run]
 *   node ingest/ats.ts remotive [--dry-run]
 *
 * ATS boards and the Remotive API need no API key. Supabase access uses
 * SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from the environment (or
 * .env / .env.local). The key is never printed.
 */

const BOARDS_CSV_URL = 'https://raw.githubusercontent.com/dougal-paw/ats-job-boards/main/boards.csv'
const REMOTIVE_URL = 'https://remotive.com/api/remote-jobs'
const SUPPORTED_ATS = ['greenhouse', 'lever', 'ashby'] as const
type AtsName = (typeof SUPPORTED_ATS)[number]

type SupabaseEnv = { url: string; key: string }

type CompanyRow = Record<string, unknown>

type Company = {
  id: number | null
  company_name: string
  ats: AtsName
  rawAts: string
  eu: boolean
  slug: string
  careers_url: string | null
}

type JobRow = {
  company_name: string
  job_title: string
  job_url: string
  location: string | null
  job_type: string | null
  department: string | null
  description: string | null
  posted_date: string | null
  source_ats: string
  company_slug: string
  is_active: boolean
  group_number: number | null
}

const USAGE = `Jobora ATS ingestion

  node ingest/ats.ts run [--group=1] [--size=150] [--dry-run]
  node ingest/ats.ts run --all [--size=150] [--start=1] [--dry-run]
  node ingest/ats.ts remotive [--dry-run]

  --group=N   group number (start at 1); offset = (N - 1) * size
  --all       run all automatic batches until every active company is done
  --start=N   first batch number when used with --all (default 1)
  --size=N    companies per group (default 150)
  --dry-run   fetch and map jobs, but do not write to Supabase

Environment:
  SUPABASE_URL                 Supabase project URL
  SUPABASE_SERVICE_ROLE_KEY    server-side key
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

function readEnv(): SupabaseEnv {
  const url = (process.env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '')
  const key = (process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()
  if (!url || !key) {
    throw new Error(
      'SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required. Save them under ' +
        'Settings → Project settings → Secrets.',
    )
  }
  if (!url.startsWith('https://')) {
    throw new Error('SUPABASE_URL must start with https://')
  }
  return { url, key }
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

function headers(env: SupabaseEnv, extra: Record<string, string> = {}): Record<string, string> {
  return {
    apikey: env.key,
    authorization: `Bearer ${env.key}`,
    accept: 'application/json',
    ...extra,
  }
}

class RestError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function rest(
  env: SupabaseEnv,
  path: string,
  init: { method?: string; body?: unknown; prefer?: string } = {},
): Promise<Response> {
  const url = `${env.url}/rest/v1/${path}`
  const extra: Record<string, string> = {}
  if (init.prefer) extra.prefer = init.prefer
  if (init.body !== undefined) extra['content-type'] = 'application/json'

  let response: Response
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 120_000)
  try {
    response = await fetch(url, {
      method: init.method ?? 'GET',
      headers: headers(env, extra),
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: controller.signal,
    })
  } catch (error) {
    throw new RestError(`Supabase request failed: ${error instanceof Error ? error.message : 'network error'}`, 503)
  } finally {
    clearTimeout(timer)
  }

  if (!response.ok) {
    const detail = (await response.text().catch(() => '')).slice(0, 300)
    throw new RestError(
      `Supabase ${init.method ?? 'GET'} ${path.split('?')[0]} failed: ${response.status} ${detail}`,
      response.status,
    )
  }
  return response
}

async function restJson<T>(
  env: SupabaseEnv,
  path: string,
  init: { method?: string; body?: unknown; prefer?: string } = {},
): Promise<T> {
  const response = await rest(env, path, init)
  return (await response.json()) as T
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Fetch JSON from an ATS board.
 * - one retry after 2 seconds on network errors and 5xx,
 * - one retry after 10 seconds on HTTP 429,
 * - other 4xx responses fail at once.
 */
async function fetchWithRetry(url: string): Promise<Response> {
  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 25_000)
    let waitMs = 2000
    try {
      const response = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': 'jobora-ats-ingest/1.0' },
        signal: controller.signal,
      })
      if (response.ok) return response
      if (response.status === 429) {
        lastError = new Error('HTTP 429 (rate limited)')
        waitMs = 10_000
      } else if (response.status >= 500) {
        lastError = new Error(`HTTP ${response.status}`)
      } else {
        throw new Error(`HTTP ${response.status}`)
      }
    } catch (error) {
      if (error instanceof Error && /^HTTP 4\d\d/.test(error.message) && !error.message.includes('429')) {
        throw error
      }
      lastError = error
    } finally {
      clearTimeout(timer)
    }
    if (attempt === 0) await sleep(waitMs)
  }
  throw lastError instanceof Error ? lastError : new Error('fetch failed')
}

function cleanString(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function isoDate(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number' && Number.isFinite(value)) {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? null : date.toISOString()
  }
  if (typeof value === 'string') {
    const numeric = /^\d+$/.test(value) ? Number(value) : NaN
    const date = Number.isFinite(numeric) ? new Date(numeric) : new Date(value)
    return Number.isNaN(date.getTime()) ? null : date.toISOString()
  }
  return null
}

function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i += 1
        } else {
          quoted = false
        }
      } else {
        field += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1
      row.push(field)
      field = ''
      if (row.some((cell) => cell.length > 0)) rows.push(row)
      row = []
    } else {
      field += ch
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    if (row.some((cell) => cell.length > 0)) rows.push(row)
  }
  if (rows.length === 0) return []
  const header = rows[0].map((cell) => cell.trim())
  return rows.slice(1).map((cells) => {
    const record: Record<string, string> = {}
    header.forEach((name, index) => {
      record[name] = (cells[index] ?? '').trim()
    })
    return record
  })
}

async function loadBoardsCsv(): Promise<{
  byKey: Map<string, Record<string, string>>
  error: string | null
}> {
  const byKey = new Map<string, Record<string, string>>()
  try {
    const response = await fetchWithRetry(BOARDS_CSV_URL)
    const text = await response.text()
    for (const row of parseCsv(text)) {
      const ats = (row.ats ?? '').toLowerCase()
      const slug = (row.slug ?? '').toLowerCase()
      if (ats && slug) byKey.set(`${ats}:${slug}`, row)
    }
    return { byKey, error: null }
  } catch (error) {
    return { byKey, error: error instanceof Error ? error.message : 'fetch failed' }
  }
}

function pickColumn(row: CompanyRow, names: string[]): string | null {
  for (const name of names) {
    if (name in row) return name
  }
  return null
}

async function readActiveCompanies(env: SupabaseEnv, offset: number, size: number): Promise<{
  companies: Company[]
  totalActive: number
  columns: string[]
}> {
  const firstResponse = await fetch(`${env.url}/rest/v1/companies_to_track?select=*&limit=1`, {
    headers: headers(env),
  })
  if (!firstResponse.ok) {
    const detail = (await firstResponse.text().catch(() => '')).slice(0, 300)
    throw new Error(`Cannot read companies_to_track: ${firstResponse.status} ${detail}`)
  }
  const firstRows = (await firstResponse.json()) as CompanyRow[]
  const first = firstRows[0]
  if (!first) {
    return { companies: [], totalActive: 0, columns: [] }
  }
  const columns = Object.keys(first)

  const activeCol = pickColumn(first, ['is_active', 'active'])
  if (!activeCol) {
    throw new Error(`companies_to_track has no is_active column. Columns: ${columns.join(', ')}`)
  }
  const slugCol = pickColumn(first, ['slug', 'company_slug'])
  const atsCol = pickColumn(first, ['ats_system', 'ats', 'ats_type', 'source_ats'])
  const nameCol = pickColumn(first, ['company_name', 'name'])
  const careersCol = pickColumn(first, ['careers_url', 'board_url', 'url'])
  if (!slugCol || !atsCol || !nameCol) {
    throw new Error(
      `companies_to_track is missing required columns (slug, ats_system, company_name). Columns: ${columns.join(', ')}`,
    )
  }

  const idCol = pickColumn(first, ['id'])
  const order = idCol ? `&order=${encodeURIComponent(idCol)}.asc` : ''
  const activeFilter = `${activeCol}=eq.true`

  const countResponse = await fetch(
    `${env.url}/rest/v1/companies_to_track?select=${encodeURIComponent(idCol ?? slugCol)}&${activeFilter}`,
    { method: 'HEAD', headers: headers(env, { prefer: 'count=exact', range: '0-0' }) },
  )
  const contentRange = countResponse.headers.get('content-range') ?? ''
  const totalActive = Number(contentRange.split('/')[1]) || 0

  const rows = await restJson<CompanyRow[]>(
    env,
    `companies_to_track?select=*&${activeFilter}${order}&limit=${size}&offset=${offset}`,
  )

  const companies: Company[] = []
  for (const row of rows) {
    const rawAts = String(row[atsCol] ?? '').trim().toLowerCase()
    const ats = SUPPORTED_ATS.find((name) => rawAts === name || rawAts.startsWith(`${name}_`) || rawAts.includes(name))
    const slug = String(row[slugCol] ?? '').trim()
    const name = String(row[nameCol] ?? '').trim()
    const careers = careersCol ? cleanString(row[careersCol]) : null
    const idValue = idCol ? Number(row[idCol]) : NaN
    if (!ats) continue
    companies.push({
      id: Number.isFinite(idValue) ? idValue : null,
      company_name: name,
      ats,
      rawAts,
      eu: rawAts.startsWith('lever-eu') || rawAts.includes('-eu'),
      slug,
      careers_url: careers,
    })
  }
  return { companies, totalActive, columns }
}

function atsEndpoint(company: Company): string {
  const encoded = encodeURIComponent(company.slug)
  if (company.ats === 'greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${encoded}/jobs`
  if (company.ats === 'lever') {
    const host = company.eu ? 'api.eu.lever.co' : 'api.lever.co'
    return `https://${host}/v0/postings/${encoded}?mode=json`
  }
  return `https://api.ashbyhq.com/posting-api/job-board/${encoded}`
}

function normalizeJobs(company: Company, payload: unknown, groupNumber: number | null): { jobs: JobRow[]; skipped: number } {
  const rawJobs: unknown[] =
    company.ats === 'lever'
      ? Array.isArray(payload)
        ? payload
        : []
      : Array.isArray((payload as { jobs?: unknown })?.jobs)
        ? ((payload as { jobs: unknown[] }).jobs)
        : []

  const jobs: JobRow[] = []
  const seen = new Set<string>()
  let skipped = 0

  for (const item of rawJobs) {
    const job = (item ?? {}) as Record<string, any>
    let title: string | null
    let jobUrl: string | null
    let location: string | null
    let jobType: string | null = null
    let department: string | null = null
    let description: string | null = null
    let postedDate: string | null = null

    if (company.ats === 'greenhouse') {
      title = cleanString(job.title)
      jobUrl = cleanString(job.absolute_url)
      location = cleanString(job.location?.name)
      department = cleanString(job.departments?.[0]?.name)
      description = cleanString(job.content)
      postedDate = isoDate(job.updated_at)
    } else if (company.ats === 'lever') {
      title = cleanString(job.text)
      jobUrl = cleanString(job.hostedUrl)
      location = cleanString(job.categories?.location)
      jobType = cleanString(job.categories?.commitment)
      department = cleanString(job.categories?.team)
      description = cleanString(job.descriptionPlain)
      postedDate = isoDate(job.createdAt)
    } else {
      title = cleanString(job.title)
      jobUrl = cleanString(job.jobUrl)
      location = cleanString(job.location)
      jobType = cleanString(job.employmentType)
      department = cleanString(job.department)
      description = cleanString(job.descriptionHtml)
      postedDate = isoDate(job.publishedAt)
    }

    if (!title || !jobUrl || seen.has(jobUrl)) {
      skipped += 1
      continue
    }
    seen.add(jobUrl)
    jobs.push({
      company_name: company.company_name,
      job_title: title,
      job_url: jobUrl,
      location,
      job_type: jobType,
      department,
      description,
      posted_date: postedDate,
      source_ats: company.ats,
      company_slug: company.slug,
      is_active: true,
      group_number: groupNumber,
    })
  }
  return { jobs, skipped }
}

function inFilter(values: string[]): string {
  return `in.(${values.map((value) => `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')})`
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

async function mapPool<T>(items: T[], limit: number, worker: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next
      next += 1
      await worker(items[index], index)
    }
  })
  await Promise.all(runners)
}

async function insertJobsSequential(
  env: SupabaseEnv,
  rows: JobRow[],
): Promise<{ inserted: number; failed: number }> {
  let inserted = 0
  let failed = 0
  for (const part of chunk(rows, 25)) {
    try {
      await rest(env, 'jobs', { method: 'POST', body: part, prefer: 'return=minimal' })
      inserted += part.length
    } catch (error) {
      if (part.length > 1) {
        const mid = Math.floor(part.length / 2)
        const left = await insertJobsSequential(env, part.slice(0, mid))
        const right = await insertJobsSequential(env, part.slice(mid))
        inserted += left.inserted + right.inserted
        failed += left.failed + right.failed
      } else {
        failed += 1
        console.warn(
          `  insert failed for ${part[0]?.job_url}: ${error instanceof Error ? error.message : error}`,
        )
      }
    }
  }
  return { inserted, failed }
}

async function insertJobs(
  env: SupabaseEnv,
  rows: JobRow[],
): Promise<{ inserted: number; failed: number }> {
  let inserted = 0
  let failed = 0
  const parts = chunk(rows, 100)
  await mapPool(parts, 8, async (part) => {
    let lastError: unknown
    for (let attempt = 0; attempt < 3; attempt += 1) {
      if (attempt > 0) await sleep(800 * attempt)
      try {
        await rest(env, 'jobs', { method: 'POST', body: part, prefer: 'return=minimal' })
        inserted += part.length
        return
      } catch (error) {
        lastError = error
        if (error instanceof RestError && error.status >= 400 && error.status < 500 && error.status !== 429) {
          break
        }
      }
    }
    const result = await insertJobsSequential(env, part)
    inserted += result.inserted
    failed += result.failed
    if (result.failed > 0 && lastError) {
      console.warn(`  batch insert fell back after: ${lastError instanceof Error ? lastError.message : lastError}`)
    }
  })
  return { inserted, failed }
}

async function patchByUrls(
  env: SupabaseEnv,
  urls: string[],
  body: Record<string, unknown>,
): Promise<void> {
  for (const part of chunk(urls, 40)) {
    const query = new URLSearchParams()
    query.set('job_url', inFilter(part))
    await rest(env, `jobs?${query.toString()}`, { method: 'PATCH', body, prefer: 'return=minimal' })
  }
}

/** All stored rows for one company board, in one request (paginated by 1000). */
async function getStoredByCompany(env: SupabaseEnv, company: Company): Promise<Map<string, { is_active: boolean | null }>> {
  const stored = new Map<string, { is_active: boolean | null }>()
  const pageSize = 1000
  for (let offset = 0; ; offset += pageSize) {
    const query = new URLSearchParams()
    query.set('select', 'job_url,is_active')
    query.set('company_slug', `eq.${company.slug}`)
    query.set('source_ats', `eq.${company.ats}`)
    query.set('order', 'job_url.asc')
    query.set('limit', String(pageSize))
    query.set('offset', String(offset))
    const rows = await restJson<{ job_url: string; is_active: boolean | null }[]>(env, `jobs?${query.toString()}`)
    for (const row of rows) stored.set(row.job_url, { is_active: row.is_active })
    if (rows.length < pageSize) break
  }
  return stored
}

type CompanyOutcome = {
  company: Company
  ok: boolean
  reason: string | null
  found: number
  inserted: number
  failed: number
  existing: number
  reopened: number
  closed: number
  skipped: number
  examples: JobRow[]
}

async function processCompany(
  env: SupabaseEnv,
  company: Company,
  dryRun: boolean,
  groupNumber: number | null,
): Promise<CompanyOutcome> {
  const outcome: CompanyOutcome = {
    company,
    ok: false,
    reason: null,
    found: 0,
    inserted: 0,
    failed: 0,
    existing: 0,
    reopened: 0,
    closed: 0,
    skipped: 0,
    examples: [],
  }

  if (!company.slug) {
    outcome.reason = 'empty slug'
    return outcome
  }

  let payload: unknown
  try {
    const response = await fetchWithRetry(atsEndpoint(company))
    payload = await response.json()
  } catch (error) {
    outcome.reason = error instanceof Error ? error.message : 'fetch failed'
    return outcome
  }

  const { jobs, skipped } = normalizeJobs(company, payload, groupNumber)
  outcome.ok = true
  outcome.found = jobs.length
  outcome.skipped = skipped
  outcome.examples = jobs.slice(0, 3)
  if (dryRun) return outcome

  const stored = await getStoredByCompany(env, company)
  const currentUrls = new Set(jobs.map((job) => job.job_url))
  const toInsert = jobs.filter((job) => !stored.has(job.job_url))
  const toReopen = jobs
    .filter((job) => {
      const row = stored.get(job.job_url)
      return row !== undefined && row.is_active !== true
    })
    .map((job) => job.job_url)
  const toClose = [...stored.entries()]
    .filter(([url, row]) => row.is_active === true && !currentUrls.has(url))
    .map(([url]) => url)

  outcome.existing = jobs.length - toInsert.length

  if (toInsert.length > 0) {
    const result = await insertJobs(env, toInsert)
    outcome.inserted = result.inserted
    outcome.failed = result.failed
    outcome.examples = toInsert.slice(0, 3)
  }

  if (toReopen.length > 0) {
    await patchByUrls(env, toReopen, { is_active: true })
    outcome.reopened = toReopen.length
  }
  if (toClose.length > 0) {
    await patchByUrls(env, toClose, { is_active: false })
    outcome.closed = toClose.length
  }

  return outcome
}

type ReportTotals = ReturnType<typeof summarize>

function summarize(outcomes: CompanyOutcome[], examplesLimit = 10) {
  const succeeded = outcomes.filter((outcome) => outcome.ok)
  const failed = outcomes.filter((outcome) => !outcome.ok)
  const totals = {
    inserted: outcomes.reduce((sum, item) => sum + item.inserted, 0),
    found: outcomes.reduce((sum, item) => sum + item.found, 0),
    existing: outcomes.reduce((sum, item) => sum + item.existing, 0),
    reopened: outcomes.reduce((sum, item) => sum + item.reopened, 0),
    closed: outcomes.reduce((sum, item) => sum + item.closed, 0),
    failedRows: outcomes.reduce((sum, item) => sum + item.failed, 0),
  }
  const byAts = Object.fromEntries(
    SUPPORTED_ATS.map((ats) => {
      const list = outcomes.filter((item) => item.company.ats === ats)
      return [
        ats,
        {
          tried: list.length,
          succeeded: list.filter((item) => item.ok).length,
          failed: list.filter((item) => !item.ok).length,
          found: list.reduce((sum, item) => sum + item.found, 0),
          saved: list.reduce((sum, item) => sum + item.inserted, 0),
        },
      ]
    }),
  )
  const exampleJobs = outcomes.flatMap((item) => (item.inserted > 0 ? item.examples : [])).slice(0, examplesLimit)
  return { tried: outcomes.length, succeeded: succeeded.length, failed, totals, byAts, exampleJobs }
}

function printReport(summary: ReportTotals, title: string, examplesLimit = 0): void {
  console.log(`\n=== ${title} ===`)
  console.log(`companies tried:    ${summary.tried}`)
  console.log(`companies succeeded: ${summary.succeeded}`)
  console.log(`companies failed:    ${summary.failed.length}`)
  console.log(`jobs found on boards: ${summary.totals.found}`)
  console.log(`jobs saved (new):     ${summary.totals.inserted}`)
  console.log(`jobs already stored:  ${summary.totals.existing}`)
  console.log(`jobs reopened:        ${summary.totals.reopened}`)
  console.log(`jobs closed (inactive): ${summary.totals.closed}`)
  if (summary.totals.failedRows > 0) console.log(`rows that failed to insert: ${summary.totals.failedRows}`)
  console.log('by ATS:')
  for (const ats of SUPPORTED_ATS) {
    const stat = summary.byAts[ats]
    console.log(
      `  ${ats}: tried ${stat.tried}, succeeded ${stat.succeeded}, failed ${stat.failed}, found ${stat.found}, new ${stat.saved}`,
    )
  }
  if (summary.failed.length > 0) {
    console.log('failed companies:')
    for (const item of summary.failed) {
      console.log(`  - ${item.company.company_name} (${item.company.ats}/${item.company.slug || '-'}): ${item.reason}`)
    }
  }
  if (examplesLimit > 0 && summary.exampleJobs.length > 0) {
    console.log('example jobs:')
    for (const job of summary.exampleJobs.slice(0, examplesLimit)) {
      console.log(
        `  - title: ${job.job_title}\n    company: ${job.company_name}\n    location: ${job.location ?? 'not stated'}\n    job_url: ${job.job_url}`,
      )
    }
  }
}

function makeOutcome(company: Company, error: unknown): CompanyOutcome {
  return {
    company,
    ok: false,
    reason: error instanceof Error ? error.message : 'unknown error',
    found: 0,
    inserted: 0,
    failed: 0,
    existing: 0,
    reopened: 0,
    closed: 0,
    skipped: 0,
    examples: [],
  }
}

async function runBatch(
  env: SupabaseEnv,
  group: number,
  size: number,
  dryRun: boolean,
  boards: { byKey: Map<string, Record<string, string>>; error: string | null },
  concurrency: number,
): Promise<{ outcomes: CompanyOutcome[]; totalActive: number }> {
  const offset = (group - 1) * size
  const { companies, totalActive } = await readActiveCompanies(env, offset, size)
  if (companies.length === 0) return { outcomes: [], totalActive }
  console.log(`\n--- batch ${group}: companies ${offset + 1}-${offset + companies.length} of ${totalActive} ---`)

  const outcomes: CompanyOutcome[] = new Array(companies.length)
  await mapPool(companies, Math.max(1, concurrency), async (company, index) => {
    if (!boards.error) {
      const key = `${company.rawAts}:${company.slug.toLowerCase()}`
      if (!boards.byKey.has(key)) {
        console.log(`  note: ${company.company_name} (${company.rawAts}/${company.slug}) not found in boards.csv`)
      }
    }
    let outcome: CompanyOutcome
    try {
      outcome = await processCompany(env, company, dryRun, group)
    } catch (error) {
      outcome = makeOutcome(company, error)
    }
    outcomes[index] = outcome
    const status = outcome.ok ? 'ok' : `failed (${outcome.reason})`
    console.log(
      `[g${group} ${index + 1}/${companies.length}] ${company.company_name} (${company.ats}/${company.slug || '-'}): ${status}` +
        (outcome.ok
          ? ` · found ${outcome.found} · new ${outcome.inserted} · existing ${outcome.existing} · reopened ${outcome.reopened} · closed ${outcome.closed}`
          : ''),
    )
  })
  return { outcomes, totalActive }
}

async function runAts(args: string[]): Promise<void> {
  const env = readEnv()
  const all = args.includes('--all')
  const group = positive(flagValue(args, 'group'), 1)
  const start = positive(flagValue(args, 'start'), 1)
  const size = positive(flagValue(args, 'size'), 150)
  const dryRun = args.includes('--dry-run')
  const concurrency = positive(flagValue(args, 'concurrency'), 6)

  console.log(`ATS ingestion: ${all ? `all batches from ${start}` : `group ${group}`}, size ${size}${dryRun ? ' (dry run)' : ''}`)

  const boards = await loadBoardsCsv()
  if (boards.error) {
    console.log(`boards.csv not loaded (${boards.error}); continuing without confirmation`)
  }

  if (!all) {
    const { outcomes, totalActive } = await runBatch(env, group, size, dryRun, boards, concurrency)
    console.log(`companies_to_track active rows: ${totalActive}`)
    if (outcomes.length === 0) {
      console.log('No active supported companies found in this group. Nothing to do.')
      return
    }
    const summary = summarize(outcomes)
    printReport(summary, `Group ${group} report`, 5)
    return
  }

  const allOutcomes: CompanyOutcome[] = []
  let current = start
  for (;;) {
    const { outcomes, totalActive } = await runBatch(env, current, size, dryRun, boards, concurrency)
    if (outcomes.length === 0) {
      console.log(`\nNo more active companies after batch ${current - 1}. Total active rows: ${totalActive}`)
      break
    }
    allOutcomes.push(...outcomes)
    const summary = summarize(outcomes)
    console.log(
      `batch ${current} done: tried ${summary.tried}, ok ${summary.succeeded}, failed ${summary.failed.length}, new jobs ${summary.totals.inserted}, elapsed total ${Math.round(process.uptime())}s`,
    )
    if (outcomes.length < size) {
      console.log(`\nLast batch reached at ${current}.`)
      break
    }
    current += 1
  }

  const summary = summarize(allOutcomes)
  printReport(summary, 'ALL BATCHES report', 10)
}

function remotiveSlug(companyName: string): string {
  return companyName.trim().toLowerCase()
}

async function runRemotive(args: string[]): Promise<void> {
  const env = readEnv()
  const dryRun = args.includes('--dry-run')
  console.log('Remotive ingestion started')

  const response = await fetchWithRetry(REMOTIVE_URL)
  const payload = (await response.json()) as { jobs?: unknown[] }
  const rawJobs = Array.isArray(payload.jobs) ? payload.jobs : []
  console.log(`Remotive API returned ${rawJobs.length} jobs`)

  const jobs: JobRow[] = []
  const seen = new Set<string>()
  for (const item of rawJobs) {
    const job = (item ?? {}) as Record<string, any>
    const title = cleanString(job.title)
    const jobUrl = cleanString(job.url)
    const companyName = cleanString(job.company_name)
    if (!title || !jobUrl || !companyName || seen.has(jobUrl)) continue
    seen.add(jobUrl)
    jobs.push({
      company_name: companyName,
      job_title: title,
      job_url: jobUrl,
      location: cleanString(job.candidate_required_location),
      job_type: cleanString(job.job_type),
      department: cleanString(job.category),
      description: cleanString(job.description),
      posted_date: isoDate(job.publication_date),
      source_ats: 'remotive',
      company_slug: remotiveSlug(companyName),
      is_active: true,
      group_number: null,
    })
  }

  if (dryRun) {
    console.log(`Remotive dry run: ${jobs.length} valid jobs`)
    return
  }

  // Existing Remotive rows (paginated by 1000).
  const stored = new Map<string, { is_active: boolean | null }>()
  for (let offset = 0; ; offset += 1000) {
    const query = new URLSearchParams()
    query.set('select', 'job_url,is_active')
    query.set('source_ats', 'eq.remotive')
    query.set('order', 'job_url.asc')
    query.set('limit', '1000')
    query.set('offset', String(offset))
    const rows = await restJson<{ job_url: string; is_active: boolean | null }[]>(env, `jobs?${query.toString()}`)
    for (const row of rows) stored.set(row.job_url, { is_active: row.is_active })
    if (rows.length < 1000) break
  }

  const currentUrls = new Set(jobs.map((job) => job.job_url))
  const toInsert = jobs.filter((job) => !stored.has(job.job_url))
  const toReopen = jobs
    .filter((job) => {
      const row = stored.get(job.job_url)
      return row !== undefined && row.is_active !== true
    })
    .map((job) => job.job_url)
  const toClose = [...stored.entries()]
    .filter(([url, row]) => row.is_active === true && !currentUrls.has(url))
    .map(([url]) => url)

  let inserted = 0
  let failed = 0
  if (toInsert.length > 0) {
    const result = await insertJobs(env, toInsert)
    inserted = result.inserted
    failed = result.failed
  }
  if (toReopen.length > 0) await patchByUrls(env, toReopen, { is_active: true })
  if (toClose.length > 0) await patchByUrls(env, toClose, { is_active: false })

  console.log(`\n=== Remotive report ===`)
  console.log(`jobs from API:   ${jobs.length}`)
  console.log(`jobs saved (new): ${inserted}`)
  console.log(`jobs already stored: ${jobs.length - toInsert.length}`)
  console.log(`jobs reopened:   ${toReopen.length}`)
  console.log(`jobs closed (inactive): ${toClose.length}`)
  if (failed > 0) console.log(`rows that failed to insert: ${failed}`)
  console.log('example jobs:')
  for (const job of (toInsert.length > 0 ? toInsert : jobs).slice(0, 5)) {
    console.log(
      `  - title: ${job.job_title}\n    company: ${job.company_name}\n    location: ${job.location ?? 'not stated'}\n    job_url: ${job.job_url}`,
    )
  }
}

async function main(): Promise<void> {
  loadEnvFiles()
  const [, , command, ...rest] = process.argv
  if (!command || command === '--help' || command === '-h') {
    console.log(USAGE)
    return
  }
  if (command === 'run') {
    await runAts(rest)
    return
  }
  if (command === 'remotive') {
    await runRemotive(rest)
    return
  }
  console.error(`Unknown command "${command}".\n`)
  console.log(USAGE)
  process.exitCode = 2
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error)
  process.exitCode = 1
})
