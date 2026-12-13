import { existsSync } from 'node:fs'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { DatabaseSync } from 'node:sqlite'

/**
 * The Jobora read API.
 *
 * A dependency-free HTTP service over the database the ingestion worker fills
 * (`data/jobora.db`). It answers the one question the map asks: which jobs fall
 * inside this viewport, for these filters. The browser never touches SQLite.
 *
 *   GET /health
 *   GET /jobs?bbox=west,south,east,north&zoom=&limit=
 *       &q=&country=&role=&workType=&employmentType=&hiringNow=
 *   GET /jobs?list=true&limit=            newest matches anywhere, mapped or not
 *
 * Every row it returns is a real listing. Where Headcount Labs publishes no
 * value, the field is null rather than guessed: unknown seniority, industry,
 * salary and posting date stay empty, and jobs without coordinates are counted
 * as unresolved instead of being pinned somewhere arbitrary.
 */

const PORT = Number(process.env.JOBORA_API_PORT ?? 8787)
const DB_PATH = process.env.JOBORA_DB_PATH ?? 'data/jobora.db'
const DEFAULT_LIMIT = 2_500
const MAX_LIMIT = 5_000
const DAY_MS = 86_400_000

if (!existsSync(DB_PATH)) {
  console.error(`Jobora API: no database at ${DB_PATH}.\nRun "npm run ingest -- backfill" first.`)
  process.exit(1)
}

const db = new DatabaseSync(DB_PATH)
db.exec('PRAGMA query_only = ON')

type Row = Record<string, unknown>

/* ------------------------------------------------------------------ *
 * Derived dimensions
 *
 * The feed carries a free-text title and employer-supplied employment type, so
 * the role and employment filters are derived from that text in SQL. A listing
 * that matches no family is left null; the filter then simply never returns it.
 * ------------------------------------------------------------------ */

const ROLE_SQL = `CASE
  WHEN instr(lower(title), 'engineer') > 0 OR instr(lower(title), 'developer') > 0
    OR instr(lower(title), 'devops') > 0 OR instr(lower(title), 'architect') > 0
    OR instr(lower(title), 'programmer') > 0 OR instr(lower(title), 'software') > 0
    OR instr(lower(title), 'backend') > 0 OR instr(lower(title), 'frontend') > 0
    OR instr(lower(title), 'full-stack') > 0 OR instr(lower(title), 'fullstack') > 0
    OR instr(lower(title), 'qa ') > 0 OR instr(lower(title), 'tester') > 0 THEN 'Engineering'
  WHEN instr(lower(title), 'designer') > 0 OR instr(lower(title), 'ux ') > 0
    OR instr(lower(title), 'ui/ux') > 0 OR instr(lower(title), 'graphic design') > 0 THEN 'Design'
  WHEN instr(lower(title), 'product manager') > 0 OR instr(lower(title), 'product owner') > 0
    OR instr(lower(title), 'product lead') > 0 OR instr(lower(title), 'product director') > 0 THEN 'Product'
  WHEN instr(lower(title), 'data') > 0 OR instr(lower(title), 'machine learning') > 0
    OR instr(lower(title), 'analyst') > 0 OR instr(lower(title), 'scientist') > 0
    OR instr(lower(title), 'analytics') > 0 THEN 'Data'
  WHEN instr(lower(title), 'sales') > 0 OR instr(lower(title), 'account executive') > 0
    OR instr(lower(title), 'business development') > 0 OR instr(lower(title), 'sdr') > 0 THEN 'Sales'
  WHEN instr(lower(title), 'marketing') > 0 OR instr(lower(title), 'growth') > 0
    OR instr(lower(title), 'content') > 0 OR instr(lower(title), 'seo') > 0
    OR instr(lower(title), 'brand') > 0 OR instr(lower(title), 'social media') > 0
    OR instr(lower(title), 'communications') > 0 THEN 'Marketing'
  WHEN instr(lower(title), 'financ') > 0 OR instr(lower(title), 'accountant') > 0
    OR instr(lower(title), 'accounting') > 0 OR instr(lower(title), 'audit') > 0
    OR instr(lower(title), 'treasury') > 0 OR instr(lower(title), 'tax ') > 0 THEN 'Finance'
  WHEN instr(lower(title), 'operations') > 0 OR instr(lower(title), 'support') > 0
    OR instr(lower(title), 'success') > 0 OR instr(lower(title), 'recruit') > 0
    OR instr(lower(title), 'talent') > 0 OR instr(lower(title), 'human resources') > 0
    OR instr(lower(title), 'logistics') > 0 OR instr(lower(title), 'coordinator') > 0
    OR instr(lower(title), 'administrator') > 0 OR instr(lower(title), 'manager') > 0
    OR instr(lower(title), 'specialist') > 0 OR instr(lower(title), 'officer') > 0
    OR instr(lower(title), 'technician') > 0 OR instr(lower(title), 'agent') > 0 THEN 'Operations'
  ELSE NULL END`

const SENIORITY_SQL = `CASE
  WHEN instr(lower(title), 'staff ') > 0 OR instr(lower(title), 'principal') > 0
    OR instr(lower(title), 'director') > 0 OR instr(lower(title), 'head of') > 0
    OR instr(lower(title), 'vp ') > 0 THEN 'Staff'
  WHEN instr(lower(title), 'senior') > 0 OR instr(lower(title), 'sr.') > 0
    OR instr(lower(title), 'sr ') > 0 OR instr(lower(title), 'lead') > 0 THEN 'Senior'
  WHEN instr(lower(title), 'junior') > 0 OR instr(lower(title), 'intern') > 0
    OR instr(lower(title), 'entry') > 0 OR instr(lower(title), 'graduate') > 0
    OR instr(lower(title), 'trainee') > 0 OR instr(lower(title), 'apprentice') > 0 THEN 'Junior'
  ELSE NULL END`

/** Employer-supplied employment types are free text: Full time, FULL_TIME, Temporary … */
const EMPLOYMENT_SQL = `CASE
  WHEN employment_type IS NULL THEN NULL
  WHEN instr(lower(employment_type), 'intern') > 0 THEN 'Internship'
  WHEN instr(lower(employment_type), 'part') > 0 THEN 'Part-time'
  WHEN instr(lower(employment_type), 'contract') > 0
    OR instr(lower(employment_type), 'temporary') > 0
    OR instr(lower(employment_type), 'freelance') > 0 THEN 'Contract'
  WHEN instr(lower(employment_type), 'full') > 0 THEN 'Full-time'
  ELSE NULL END`

const WORK_SQL = `CASE
  WHEN work_arrangement = 'remote' THEN 'Remote'
  WHEN work_arrangement = 'hybrid' THEN 'Hybrid'
  WHEN work_arrangement IS NULL THEN NULL
  ELSE 'On-site' END`

/* ------------------------------------------------------------------ */

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' })

function countryName(code: unknown): string | null {
  if (typeof code !== 'string' || !code) return null
  try {
    return regionNames.of(code.toUpperCase()) ?? code
  } catch {
    return code
  }
}

/** ISO alpha-2 → English country name, so filters can use the names the map shows. */
const countryCodesByName = new Map<string, string>()
for (const row of db.prepare('SELECT DISTINCT country FROM jobs WHERE country IS NOT NULL').all() as Row[]) {
  const code = typeof row.country === 'string' ? row.country : null
  const name = countryName(code)
  if (code && name) countryCodesByName.set(name.toLowerCase(), code)
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

const CURRENCY_SYMBOL: Record<string, string> = {
  USD: '$',
  GBP: '£',
  EUR: '€',
  CAD: 'CA$',
  AUD: 'A$',
  NZD: 'NZ$',
  INR: '₹',
  JPY: '¥',
  CHF: 'CHF ',
  SEK: 'SEK ',
  NOK: 'NOK ',
  DKK: 'DKK ',
  PLN: 'PLN ',
  BRL: 'R$',
  ZAR: 'ZAR ',
}

/** Only what the posting itself published; no band is invented for a missing salary. */
function formatSalary(row: Row): string | null {
  const min = typeof row.pay_min === 'number' ? row.pay_min : null
  const max = typeof row.pay_max === 'number' ? row.pay_max : null
  if (min === null && max === null) return null
  const currency = typeof row.pay_currency === 'string' ? row.pay_currency.toUpperCase() : ''
  const symbol = CURRENCY_SYMBOL[currency] ?? (currency ? `${currency} ` : '')
  const interval = typeof row.pay_interval === 'string' ? row.pay_interval.toLowerCase() : ''

  const amount = (value: number): number =>
    /year|annum|annual/.test(interval) && value >= 1_000 ? Math.round(value / 1_000) : Math.round(value)
  const suffix = /year|annum|annual/.test(interval)
    ? 'k'
    : /hour|hr/.test(interval)
      ? '/hr'
      : /month/.test(interval)
        ? '/mo'
        : /day|daily/.test(interval)
          ? '/day'
          : ''

  if (min !== null && max !== null && min !== max) {
    return `${symbol}${amount(min)}${suffix} – ${symbol}${amount(max)}${suffix}`
  }
  return `${symbol}${amount((min ?? max) as number)}${suffix}`
}

function postedDaysAgo(value: unknown): number | null {
  if (typeof value !== 'string' || !value) return null
  const posted = Date.parse(value)
  if (Number.isNaN(posted)) return null
  return Math.max(0, Math.floor((Date.now() - posted) / DAY_MS))
}

function toJob(row: Row): Record<string, unknown> {
  const city = typeof row.city === 'string' && row.city ? row.city : ''
  const country = countryName(row.country) ?? ''
  const lat = typeof row.lat === 'number' ? row.lat : null
  const lng = typeof row.lng === 'number' ? row.lng : null
  const url =
    (typeof row.apply_url === 'string' ? row.apply_url : null) ??
    (typeof row.posting_url === 'string' ? row.posting_url : null) ??
    ''

  return {
    id: row.job_id,
    title: typeof row.title === 'string' && row.title ? row.title : 'Untitled role',
    company: typeof row.employer === 'string' && row.employer ? row.employer : 'Unknown company',
    cityId: slug(city || country || 'unknown'),
    city,
    country,
    lat,
    lng,
    locationSource: lat !== null && lng !== null ? 'job-record' : 'unresolved',
    employmentType: row.employment_type_derived ?? null,
    workArrangement: row.work_arrangement_derived ?? null,
    role: row.role ?? null,
    industry: null,
    seniority: row.seniority ?? null,
    salary: formatSalary(row),
    url,
    postedDaysAgo: postedDaysAgo(row.posted_at),
    hiringNow: Number(row.stale) === 0,
    yc: null,
    accelerator: null,
    source: 'live',
  }
}

/* ------------------------------------------------------------------ */

type Query = {
  filters: string[]
  params: Array<string | number>
  bbox: { west: number; south: number; east: number; north: number } | null
  limit: number
}

function parseQuery(url: URL): Query | { error: string } {
  const filters: string[] = []
  const params: Array<string | number> = []

  const q = url.searchParams.get('q')?.trim()
  if (q) {
    filters.push(
      `(instr(lower(title), lower(?)) > 0 OR instr(lower(employer), lower(?)) > 0 OR instr(lower(city), lower(?)) > 0)`,
    )
    params.push(q, q, q)
  }

  const country = url.searchParams.get('country')?.trim()
  if (country) {
    const code = countryCodesByName.get(country.toLowerCase())
    if (!code) return { filters: [], params: [], bbox: null, limit: 0 }
    filters.push('country = ?')
    params.push(code)
  }

  const role = url.searchParams.get('role')?.trim()
  if (role) {
    filters.push(`(${ROLE_SQL}) = ?`)
    params.push(role)
  }

  const workType = url.searchParams.get('workType')?.trim()
  if (workType) filters.push(`(${WORK_SQL}) = ?`)
  if (workType) params.push(workType)

  const employmentType = url.searchParams.get('employmentType')?.trim()
  if (employmentType) {
    filters.push(`(${EMPLOYMENT_SQL}) = ?`)
    params.push(employmentType)
  }

  if (url.searchParams.get('hiringNow') === 'true') filters.push('stale = 0')

  // Headcount Labs publishes neither funding rounds, accelerators nor industries.
  // Asking for them returns nothing rather than silently ignoring the filter.
  for (const unsupported of ['yc', 'accelerator', 'industry']) {
    if (url.searchParams.get(unsupported)?.trim()) return { filters: [], params: [], bbox: null, limit: 0 }
  }

  let bbox: Query['bbox'] = null
  const rawBox = url.searchParams.get('bbox')
  if (rawBox) {
    const parts = rawBox.split(',').map((part) => Number(part))
    if (parts.length !== 4 || parts.some((value) => !Number.isFinite(value))) {
      return { error: 'bbox must be west,south,east,north' }
    }
    bbox = { west: parts[0], south: parts[1], east: parts[2], north: parts[3] }
  }

  const requested = Number(url.searchParams.get('limit') ?? DEFAULT_LIMIT)
  const limit = Number.isFinite(requested) && requested > 0 ? Math.min(MAX_LIMIT, Math.floor(requested)) : DEFAULT_LIMIT

  return { filters, params, bbox, limit }
}

function countJobs(filters: string[], params: Array<string | number>, extra: string[] = []): number {
  const where = [...filters, ...extra]
  const sql = `SELECT COUNT(*) AS c FROM jobs${where.length ? ` WHERE ${where.join(' AND ')}` : ''}`
  const row = db.prepare(sql).get(...params) as Row | undefined
  return typeof row?.c === 'number' ? row.c : Number(row?.c ?? 0)
}

const SELECT_COLUMNS = `
  job_id, title, employer, city, country, lat, lng, work_arrangement, employment_type,
  pay_min, pay_max, pay_currency, pay_interval, apply_url, posting_url, posted_at, stale,
  (${ROLE_SQL}) AS role,
  (${SENIORITY_SQL}) AS seniority,
  (${EMPLOYMENT_SQL}) AS employment_type_derived,
  (${WORK_SQL}) AS work_arrangement_derived`

function handleJobs(url: URL): { status: number; body: unknown } {
  const parsed = parseQuery(url)
  if ('error' in parsed) return { status: 400, body: { error: parsed.error } }
  // An unsupported filter (or unknown country) matches nothing.
  if (parsed.limit === 0) return { status: 200, body: { jobs: [], total: 0, unresolvedCount: 0 } }

  const total = countJobs(parsed.filters, parsed.params)
  const unresolvedCount = countJobs(parsed.filters, parsed.params, ['(lat IS NULL OR lng IS NULL)'])

  // The list view takes every match, so it drops the coordinate requirement
  // and the map window. Roles with no coordinates reach the visitor there.
  const listMode = url.searchParams.get('list') === 'true'
  const extra: string[] = listMode ? [] : ['lat IS NOT NULL', 'lng IS NOT NULL']
  if (!listMode && parsed.bbox) {
    extra.push('lat BETWEEN ? AND ?')
    if (parsed.bbox.west <= parsed.bbox.east) extra.push('lng BETWEEN ? AND ?')
    else extra.push('(lng >= ? OR lng <= ?)')
  }

  const where = [...parsed.filters, ...extra]
  const params: Array<string | number> = [...parsed.params]
  if (parsed.bbox) {
    params.push(parsed.bbox.south, parsed.bbox.north, parsed.bbox.west, parsed.bbox.east)
  }

  const rows = db
    .prepare(
      `SELECT ${SELECT_COLUMNS} FROM jobs${where.length ? ` WHERE ${where.join(' AND ')}` : ''}
       ORDER BY posted_at DESC NULLS LAST LIMIT ?`,
    )
    .all(...params, parsed.limit) as Row[]

  return { status: 200, body: { jobs: rows.map(toJob), total, unresolvedCount } }
}

function send(response: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'content-length': Buffer.byteLength(payload),
  })
  response.end(payload)
}

const server = createServer((request: IncomingMessage, response: ServerResponse) => {
  const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`)

  try {
    if (request.method === 'OPTIONS') {
      response.writeHead(204, {
        'access-control-allow-origin': '*',
        'access-control-allow-methods': 'GET, OPTIONS',
        'access-control-allow-headers': 'accept, content-type',
      })
      response.end()
      return
    }
    if (request.method !== 'GET') {
      send(response, 405, { error: 'only GET is supported' })
      return
    }

    if (url.pathname === '/' || url.pathname === '/health') {
      const total = countJobs([], [])
      const withCoordinates = countJobs([], [], ['lat IS NOT NULL AND lng IS NOT NULL'])
      send(response, 200, { ok: true, jobs: total, withCoordinates, database: DB_PATH })
      return
    }

    if (url.pathname === '/jobs') {
      const result = handleJobs(url)
      send(response, result.status, result.body)
      return
    }

    send(response, 404, { error: 'not found' })
  } catch (error) {
    console.error('[jobora-api]', error)
    send(response, 500, { error: error instanceof Error ? error.message : 'internal error' })
  }
})

server.listen(PORT, '0.0.0.0', () => {
  const total = countJobs([], [])
  console.log(`Jobora API listening on http://0.0.0.0:${PORT} (${total} jobs from ${DB_PATH})`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    server.close(() => {
      db.close()
      process.exit(0)
    })
  })
}
