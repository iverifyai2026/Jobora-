import type { Job } from '../src/data/jobs'
import type { Env } from './supabase'
import { rpc } from './supabase'

/**
 * /api/jobs on top of the `jobora_api_jobs` SQL function.
 *
 * The filter, role/seniority/employment derivation and ordering SQL is unchanged
 * — it simply runs inside Supabase now instead of being sent over a socket. All
 * user input travels as JSON values and is read with `->>` inside the function,
 * so nothing is interpolated into SQL text.
 */

const CURRENCY_SYMBOL: Record<string, string> = {
  USD: '$', GBP: '£', EUR: '€', CAD: 'CA$', AUD: 'A$', NZD: 'NZ$', INR: '₹', JPY: '¥',
  CHF: 'CHF ', SEK: 'SEK ', NOK: 'NOK ', DKK: 'DKK ', PLN: 'PLN ', BRL: 'R$', ZAR: 'ZAR ',
}

function formatSalary(row: Record<string, unknown>): string | null {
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
  return Math.max(0, Math.floor((Date.now() - posted) / 86_400_000))
}

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' })
function countryName(code: unknown): string {
  if (typeof code !== 'string' || !code) return ''
  try {
    return regionNames.of(code.toUpperCase()) ?? code
  } catch {
    return code
  }
}

function slug(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

function mapRow(row: Record<string, unknown>): Job {
  const city = typeof row.city === 'string' && row.city ? row.city : ''
  const country = countryName(row.country)
  const lat = typeof row.lat === 'number' ? row.lat : null
  const lng = typeof row.lng === 'number' ? row.lng : null
  const url =
    (typeof row.apply_url === 'string' ? row.apply_url : null) ??
    (typeof row.posting_url === 'string' ? row.posting_url : null) ??
    ''
  return {
    id: String(row.job_id),
    title: typeof row.title === 'string' && row.title ? row.title : 'Untitled role',
    company: typeof row.employer === 'string' && row.employer ? row.employer : 'Unknown company',
    cityId: slug(city || country || 'unknown'),
    city,
    country,
    lat,
    lng,
    locationSource:
      row.location_source === 'city-record'
        ? 'city-record'
        : lat !== null && lng !== null
          ? 'job-record'
          : 'unresolved',
    employmentType: (row.employment_type_derived as Job['employmentType']) ?? null,
    workArrangement: (row.work_arrangement_derived as Job['workArrangement']) ?? null,
    role: (row.role as Job['role']) ?? null,
    industry: null,
    seniority: (row.seniority as Job['seniority']) ?? null,
    salary: formatSalary(row),
    url,
    postedDaysAgo: postedDaysAgo(row.posted_at),
    hiringNow: Number(row.stale) === 0,
    yc: null,
    accelerator: null,
    source: 'live',
  }
}

let countryMapCache: Map<string, string> | null = null
let countryMapAt = 0

/**
 * English country name -> ISO code, built from the codes that are actually
 * stored. Cached for a minute per isolate; it is a tiny list (one row per
 * country in use), so this never loads job rows.
 */
async function countryCodeMap(env: Env): Promise<Map<string, string>> {
  if (countryMapCache && Date.now() - countryMapAt < 60_000) return countryMapCache
  const codes = await rpc<string[]>(env, 'jobora_api_countries')
  const map = new Map<string, string>()
  const names = new Intl.DisplayNames(['en'], { type: 'region' })
  for (const code of Array.isArray(codes) ? codes : []) {
    if (typeof code !== 'string' || !code) continue
    let name = code
    try {
      name = names.of(code.toUpperCase()) ?? code
    } catch {
      name = code
    }
    map.set(name.toLowerCase(), code)
  }
  countryMapCache = map
  countryMapAt = Date.now()
  return map
}

export type JobsResult = { status: number; body: unknown }

type JobsRpcResult = {
  jobs?: Array<Record<string, unknown>>
  total?: number
  unresolvedCount?: number
}

export async function handleJobs(request: Request, env: Env): Promise<JobsResult> {
  const url = new URL(request.url)
  if (url.pathname !== '/api/jobs' && url.pathname !== '/jobs') {
    return { status: 404, body: { error: 'not found' } }
  }

  const q = url.searchParams.get('q')?.trim() ?? ''
  const country = url.searchParams.get('country')?.trim() ?? ''
  const role = url.searchParams.get('role')?.trim() ?? ''
  const workType = url.searchParams.get('workType')?.trim() ?? ''
  const employmentType = url.searchParams.get('employmentType')?.trim() ?? ''
  const hiringNow = url.searchParams.get('hiringNow') === 'true'
  const yc = url.searchParams.get('yc')?.trim() ?? ''
  const accelerator = url.searchParams.get('accelerator')?.trim() ?? ''
  const industry = url.searchParams.get('industry')?.trim() ?? ''

  // Headcount Labs publishes neither funding rounds, accelerators nor industries.
  if (yc || accelerator || industry) {
    return { status: 200, body: { jobs: [], total: 0, unresolvedCount: 0 } }
  }

  // The list view asks for the newest roles anywhere, with or without
  // coordinates, so the map window does not apply and no bbox is read.
  const listMode = url.searchParams.get('list') === 'true'
  const rawBox = listMode ? null : url.searchParams.get('bbox')
  const filters: Record<string, string> = {}
  if (q) filters.q = `%${q}%`
  if (role) filters.role = role
  if (workType) filters.work_type = workType
  if (employmentType) filters.employment_type = employmentType
  if (hiringNow) filters.hiring_now = 'true'

  if (rawBox) {
    const parts = rawBox.split(',').map((part) => Number(part))
    if (parts.length !== 4 || parts.some((value) => !Number.isFinite(value))) {
      return { status: 400, body: { error: 'bbox must be west,south,east,north' } }
    }
    const [west, south, east, north] = parts
    if (south > north || west < -180 || east > 180 || west < -180 || south < -90 || north > 90) {
      return { status: 400, body: { error: 'bbox must be west,south,east,north' } }
    }
    filters.south = String(south)
    filters.north = String(north)
    filters.west = String(west)
    filters.east = String(east)
  }

  if (country) {
    const code = (await countryCodeMap(env)).get(country.toLowerCase())
    if (!code) {
      return { status: 200, body: { jobs: [], total: 0, unresolvedCount: 0 } }
    }
    filters.country = code
  }

  const fallback = listMode ? 300 : 10000
  const cap = listMode ? 300 : 10000
  const requested = Number(url.searchParams.get('limit') ?? fallback)
  const limit = Number.isFinite(requested) && requested > 0 ? Math.min(cap, Math.floor(requested)) : fallback

  // Both functions return the same row shape; only the window differs.
  const result = await rpc<JobsRpcResult>(env, listMode ? 'jobora_api_job_list' : 'jobora_api_jobs', {
    p_filters: filters,
    p_limit: limit,
  })
  const rows = Array.isArray(result?.jobs) ? result.jobs : []
  const jobs = rows.map((row) => mapRow(row))

  return {
    status: 200,
    body: {
      jobs,
      total: Number(result?.total ?? 0),
      unresolvedCount: Number(result?.unresolvedCount ?? 0),
    },
  }
}
