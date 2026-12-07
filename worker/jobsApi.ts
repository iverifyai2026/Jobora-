import type { Client } from 'pg'
import type { Job } from '../src/data/jobs'
import type { Env } from './db'
import { withClient } from './db'

const ROLE_SQL = `CASE
  WHEN position('engineer' in lower(title)) > 0 OR position('developer' in lower(title)) > 0
    OR position('devops' in lower(title)) > 0 OR position('architect' in lower(title)) > 0
    OR position('programmer' in lower(title)) > 0 OR position('software' in lower(title)) > 0
    OR position('backend' in lower(title)) > 0 OR position('frontend' in lower(title)) > 0
    OR position('full-stack' in lower(title)) > 0 OR position('fullstack' in lower(title)) > 0
    OR position('qa ' in lower(title)) > 0 OR position('tester' in lower(title)) > 0 THEN 'Engineering'
  WHEN position('designer' in lower(title)) > 0 OR position('ux ' in lower(title)) > 0
    OR position('ui/ux' in lower(title)) > 0 OR position('graphic design' in lower(title)) > 0 THEN 'Design'
  WHEN position('product manager' in lower(title)) > 0 OR position('product owner' in lower(title)) > 0
    OR position('product lead' in lower(title)) > 0 OR position('product director' in lower(title)) > 0 THEN 'Product'
  WHEN position('data' in lower(title)) > 0 OR position('machine learning' in lower(title)) > 0
    OR position('analyst' in lower(title)) > 0 OR position('scientist' in lower(title)) > 0
    OR position('analytics' in lower(title)) > 0 THEN 'Data'
  WHEN position('sales' in lower(title)) > 0 OR position('account executive' in lower(title)) > 0
    OR position('business development' in lower(title)) > 0 OR position('sdr' in lower(title)) > 0 THEN 'Sales'
  WHEN position('marketing' in lower(title)) > 0 OR position('growth' in lower(title)) > 0
    OR position('content' in lower(title)) > 0 OR position('seo' in lower(title)) > 0
    OR position('brand' in lower(title)) > 0 OR position('social media' in lower(title)) > 0
    OR position('communications' in lower(title)) > 0 THEN 'Marketing'
  WHEN position('financ' in lower(title)) > 0 OR position('accountant' in lower(title)) > 0
    OR position('accounting' in lower(title)) > 0 OR position('audit' in lower(title)) > 0
    OR position('treasury' in lower(title)) > 0 OR position('tax ' in lower(title)) > 0 THEN 'Finance'
  WHEN position('operations' in lower(title)) > 0 OR position('support' in lower(title)) > 0
    OR position('success' in lower(title)) > 0 OR position('recruit' in lower(title)) > 0
    OR position('talent' in lower(title)) > 0 OR position('human resources' in lower(title)) > 0
    OR position('logistics' in lower(title)) > 0 OR position('coordinator' in lower(title)) > 0
    OR position('administrator' in lower(title)) > 0 OR position('manager' in lower(title)) > 0
    OR position('specialist' in lower(title)) > 0 OR position('officer' in lower(title)) > 0
    OR position('technician' in lower(title)) > 0 OR position('agent' in lower(title)) > 0 THEN 'Operations'
  ELSE NULL END`

const SENIORITY_SQL = `CASE
  WHEN position('staff ' in lower(title)) > 0 OR position('principal' in lower(title)) > 0
    OR position('director' in lower(title)) > 0 OR position('head of' in lower(title)) > 0
    OR position('vp ' in lower(title)) > 0 THEN 'Staff'
  WHEN position('senior' in lower(title)) > 0 OR position('sr.' in lower(title)) > 0
    OR position('sr ' in lower(title)) > 0 OR position('lead' in lower(title)) > 0 THEN 'Senior'
  WHEN position('junior' in lower(title)) > 0 OR position('intern' in lower(title)) > 0
    OR position('entry' in lower(title)) > 0 OR position('graduate' in lower(title)) > 0
    OR position('trainee' in lower(title)) > 0 OR position('apprentice' in lower(title)) > 0 THEN 'Junior'
  ELSE NULL END`

const EMPLOYMENT_SQL = `CASE
  WHEN employment_type IS NULL THEN NULL
  WHEN position('intern' in lower(employment_type)) > 0 THEN 'Internship'
  WHEN position('part' in lower(employment_type)) > 0 THEN 'Part-time'
  WHEN position('contract' in lower(employment_type)) > 0
    OR position('temporary' in lower(employment_type)) > 0
    OR position('freelance' in lower(employment_type)) > 0 THEN 'Contract'
  WHEN position('full' in lower(employment_type)) > 0 THEN 'Full-time'
  ELSE NULL END`

const WORK_SQL = `CASE
  WHEN work_arrangement = 'remote' THEN 'Remote'
  WHEN work_arrangement = 'hybrid' THEN 'Hybrid'
  WHEN work_arrangement IS NULL THEN NULL
  ELSE 'On-site' END`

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
    locationSource: lat !== null && lng !== null ? 'job-record' : 'unresolved',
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
async function countryCodeMap(client: Client): Promise<Map<string, string>> {
  if (countryMapCache && Date.now() - countryMapAt < 60_000) return countryMapCache
  const result = await client.query<{ country: string }>('SELECT DISTINCT country FROM jobora.jobs WHERE country IS NOT NULL')
  const map = new Map<string, string>()
  const names = new Intl.DisplayNames(['en'], { type: 'region' })
  for (const row of result.rows) {
    const code = row.country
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

  const rawBox = url.searchParams.get('bbox')
  let bbox: { west: number; south: number; east: number; north: number } | null = null
  if (rawBox) {
    const parts = rawBox.split(',').map((part) => Number(part))
    if (parts.length !== 4 || parts.some((value) => !Number.isFinite(value))) {
      return { status: 400, body: { error: 'bbox must be west,south,east,north' } }
    }
    bbox = { west: parts[0], south: parts[1], east: parts[2], north: parts[3] }
  }

  const requested = Number(url.searchParams.get('limit') ?? 2500)
  const limit = Number.isFinite(requested) && requested > 0 ? Math.min(5000, Math.floor(requested)) : 2500

  return withClient(env, async (client) => {
    const filters: string[] = []
    const params: Array<string | number> = []

    if (q) {
      filters.push('(title ILIKE $' + (params.length + 1) + ' OR employer ILIKE $' + (params.length + 2) + ' OR city ILIKE $' + (params.length + 3) + ')')
      params.push(`%${q}%`, `%${q}%`, `%${q}%`)
    }

    if (country) {
      const codeMap = await countryCodeMap(client)
      const code = codeMap.get(country.toLowerCase())
      if (!code) {
        return { status: 200, body: { jobs: [], total: 0, unresolvedCount: 0 } }
      }
      filters.push(`country = $${params.length + 1}`)
      params.push(code)
    }

    if (role) {
      filters.push(`(${ROLE_SQL}) = $${params.length + 1}`)
      params.push(role)
    }
    if (workType) {
      filters.push(`(${WORK_SQL}) = $${params.length + 1}`)
      params.push(workType)
    }
    if (employmentType) {
      filters.push(`(${EMPLOYMENT_SQL}) = $${params.length + 1}`)
      params.push(employmentType)
    }
    if (hiringNow) filters.push('stale = false')

    const whereBase = filters.length ? filters.join(' AND ') : 'TRUE'

    const countSql = `SELECT COUNT(*)::int AS c FROM jobora.jobs WHERE ${whereBase}`
    const totalRes = await client.query(countSql, params)
    const total = Number(totalRes.rows[0]?.c ?? 0)

    const unresolvedRes = await client.query(
      `SELECT COUNT(*)::int AS c FROM jobora.jobs WHERE ${whereBase} AND (lat IS NULL OR lng IS NULL)`,
      params,
    )
    const unresolvedCount = Number(unresolvedRes.rows[0]?.c ?? 0)

    const extra: string[] = ['lat IS NOT NULL', 'lng IS NOT NULL']
    const bboxParams: Array<string | number> = []
    if (bbox) {
      extra.push('lat BETWEEN $' + (params.length + bboxParams.length + 1) + ' AND $' + (params.length + bboxParams.length + 2))
      bboxParams.push(bbox.south, bbox.north)
      if (bbox.west <= bbox.east) {
        extra.push('lng BETWEEN $' + (params.length + bboxParams.length + 1) + ' AND $' + (params.length + bboxParams.length + 2))
        bboxParams.push(bbox.west, bbox.east)
      } else {
        extra.push('(lng >= $' + (params.length + bboxParams.length + 1) + ' OR lng <= $' + (params.length + bboxParams.length + 2) + ')')
        bboxParams.push(bbox.west, bbox.east)
      }
    }
    const where = [whereBase, ...extra].join(' AND ')
    const allParams = [...params, ...bboxParams]

    const selectSql = `
      SELECT job_id, title, employer, city, country, lat, lng, work_arrangement, employment_type,
        pay_min, pay_max, pay_currency, pay_interval, apply_url, posting_url, posted_at, stale,
        (${ROLE_SQL}) AS role,
        (${SENIORITY_SQL}) AS seniority,
        (${EMPLOYMENT_SQL}) AS employment_type_derived,
        (${WORK_SQL}) AS work_arrangement_derived
      FROM jobora.jobs
      WHERE ${where}
      ORDER BY posted_at DESC NULLS LAST
      LIMIT $${allParams.length + 1}
    `
    const rowsRes = await client.query(selectSql, [...allParams, limit])
    const jobs = rowsRes.rows.map((row) => mapRow(row as Record<string, unknown>))

    return { status: 200, body: { jobs, total, unresolvedCount } }
  })
}