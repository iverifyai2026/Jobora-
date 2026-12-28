/// <reference types="@cloudflare/workers-types" />
import type { Job } from '../src/data/jobs'

/**
 * Well-known employers, read from their own public job boards.
 *
 * Greenhouse, Ashby and Lever publish a public JSON feed for every employer
 * that uses them, so no key is needed and nothing is copied: a role carries the
 * employer's own title, location, posting date and application link. The list
 * of employers is fixed, so a visitor always sees names they know next to the
 * roles from the Jobora database.
 *
 * Only fields the board publishes are filled in. Salary is `null` when the feed
 * does not publish it, and coordinates are `null` because the feed has none:
 * these roles appear in the list, never at a guessed point on the map.
 */

type Board = {
  /** The employer name a visitor sees. */
  name: string
  ats: 'greenhouse' | 'ashby' | 'lever'
  /** The employer's public board name on that service. */
  token: string
}

export const WELL_KNOWN_BOARDS: Board[] = [
  { name: 'OpenAI', ats: 'ashby', token: 'openai' },
  { name: 'Notion', ats: 'ashby', token: 'notion' },
  { name: 'Ramp', ats: 'ashby', token: 'ramp' },
  { name: 'Stripe', ats: 'greenhouse', token: 'stripe' },
  { name: 'Anthropic', ats: 'greenhouse', token: 'anthropic' },
  { name: 'Databricks', ats: 'greenhouse', token: 'databricks' },
  { name: 'Cloudflare', ats: 'greenhouse', token: 'cloudflare' },
  { name: 'Datadog', ats: 'greenhouse', token: 'datadog' },
  { name: 'MongoDB', ats: 'greenhouse', token: 'mongodb' },
  { name: 'Coinbase', ats: 'greenhouse', token: 'coinbase' },
  { name: 'Reddit', ats: 'greenhouse', token: 'reddit' },
  { name: 'Airbnb', ats: 'greenhouse', token: 'airbnb' },
  { name: 'Figma', ats: 'greenhouse', token: 'figma' },
  { name: 'Pinterest', ats: 'greenhouse', token: 'pinterest' },
  { name: 'GitLab', ats: 'greenhouse', token: 'gitlab' },
  { name: 'Dropbox', ats: 'greenhouse', token: 'dropbox' },
  { name: 'Instacart', ats: 'greenhouse', token: 'instacart' },
  { name: 'Twitch', ats: 'greenhouse', token: 'twitch' },
  { name: 'Discord', ats: 'greenhouse', token: 'discord' },
  { name: 'Asana', ats: 'greenhouse', token: 'asana' },
]

/** How many roles one employer adds, newest first. */
const ROLES_PER_BOARD = 8
/** The most roles the endpoint returns, so the answer stays small and quick. */
const TOTAL_LIMIT = WELL_KNOWN_BOARDS.length * ROLES_PER_BOARD
const BOARD_TIMEOUT_MS = 8_000
const DAY_MS = 86_400_000

type Row = Record<string, unknown>

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function record(value: unknown): Row | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : null
}

/** Whole days since a posted date, as the board shows it. Never negative. */
function daysAgo(value: unknown): number | null {
  // Lever publishes epoch milliseconds; the other two publish ISO strings.
  const moment = typeof value === 'number' && Number.isFinite(value) ? value : Date.parse(text(value))
  if (!Number.isFinite(moment)) return null
  return Math.max(0, Math.floor((Date.now() - moment) / DAY_MS))
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'unknown'
}

function arrangement(value: string): Job['workArrangement'] {
  const label = value.trim().toLowerCase()
  if (!label) return null
  if (label.includes('remote')) return 'Remote'
  if (label.includes('hybrid')) return 'Hybrid'
  if (label.includes('onsite') || label.includes('on-site')) return 'On-site'
  return null
}

function employment(value: string): Job['employmentType'] {
  const label = value.trim().toLowerCase().replace(/[^a-z]/g, '')
  if (label === 'fulltime') return 'Full-time'
  if (label === 'parttime') return 'Part-time'
  if (label === 'contract' || label === 'contractor' || label === 'temporary') return 'Contract'
  if (label === 'intern' || label === 'internship') return 'Internship'
  return null
}

type Draft = {
  id: string
  title: string
  company: string
  location: string
  url: string
  posted: unknown
  arrangement: Job['workArrangement']
  employmentType: Job['employmentType']
}

function makeJob(draft: Draft): Job {
  const place = draft.location.length > 90 ? `${draft.location.slice(0, 87)}...` : draft.location
  return {
    id: draft.id,
    title: draft.title,
    company: draft.company,
    cityId: slug(place || draft.company),
    city: place,
    country: '',
    lat: null,
    lng: null,
    locationSource: 'unresolved',
    employmentType: draft.employmentType,
    workArrangement: draft.arrangement,
    role: null,
    industry: null,
    seniority: null,
    salary: null,
    url: draft.url,
    postedDaysAgo: daysAgo(draft.posted),
    hiringNow: true,
    yc: null,
    accelerator: null,
    source: 'live',
  }
}

function greenhouseJob(board: Board, raw: Row): Job | null {
  const title = text(raw.title)
  const url = text(raw.absolute_url)
  if (!title || !url) return null
  const place = text(record(raw.location)?.name)
  return makeJob({
    id: `greenhouse-${board.token}-${String(raw.id ?? url)}`,
    title,
    company: board.name,
    location: place,
    url,
    posted: text(raw.first_published) || text(raw.updated_at),
    arrangement: arrangement(place),
    employmentType: null,
  })
}

function ashbyJob(board: Board, raw: Row): Job | null {
  // A delisted posting is still in the feed until the next refresh.
  if (raw.isListed === false) return null
  const title = text(raw.title)
  const url = text(raw.jobUrl) || text(raw.applyUrl)
  if (!title || !url) return null
  const postal = record(record(raw.address)?.postalAddress)
  const place =
    text(raw.location) ||
    [text(postal?.addressLocality), text(postal?.addressRegion), text(postal?.addressCountry)]
      .filter(Boolean)
      .join(', ')
  return makeJob({
    id: `ashby-${board.token}-${String(raw.id ?? url)}`,
    title,
    company: board.name,
    location: place,
    url,
    posted: text(raw.publishedAt),
    arrangement: arrangement(text(raw.workplaceType)) ?? (raw.isRemote === true ? 'Remote' : null),
    employmentType: employment(text(raw.employmentType)),
  })
}

function leverJob(board: Board, raw: Row): Job | null {
  const title = text(raw.text)
  const url = text(raw.hostedUrl) || text(raw.applyUrl)
  if (!title || !url) return null
  const categories = record(raw.categories)
  const place = text(categories?.location)
  return makeJob({
    id: `lever-${board.token}-${String(raw.id ?? url)}`,
    title,
    company: board.name,
    location: place,
    url,
    posted: raw.createdAt,
    arrangement: arrangement(text(raw.workplaceType)) ?? arrangement(place),
    employmentType: employment(text(categories?.commitment)),
  })
}

function boardUrl(board: Board): string {
  if (board.ats === 'greenhouse') {
    return `https://boards-api.greenhouse.io/v1/boards/${board.token}/jobs?content=false`
  }
  if (board.ats === 'ashby') return `https://api.ashbyhq.com/posting-api/job-board/${board.token}`
  return `https://api.lever.co/v0/postings/${board.token}?mode=json`
}

async function fetchJson(url: string): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), BOARD_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      headers: { accept: 'application/json' },
      signal: controller.signal,
    })
    if (!response.ok) return null
    return (await response.json()) as unknown
  } catch {
    // One slow or broken board must not empty the whole section.
    return null
  } finally {
    clearTimeout(timer)
  }
}

async function boardJobs(board: Board): Promise<Job[]> {
  const payload = await fetchJson(boardUrl(board))
  const rows = Array.isArray(payload)
    ? payload
    : Array.isArray(record(payload)?.jobs)
      ? (record(payload)?.jobs as unknown[])
      : []

  const jobs: Job[] = []
  for (const entry of rows) {
    const raw = record(entry)
    if (!raw) continue
    const job =
      board.ats === 'greenhouse'
        ? greenhouseJob(board, raw)
        : board.ats === 'ashby'
          ? ashbyJob(board, raw)
          : leverJob(board, raw)
    if (job) jobs.push(job)
  }

  // Newest first, so each employer's slice holds roles a visitor can still act on.
  jobs.sort((a, b) => (a.postedDaysAgo ?? 999) - (b.postedDaysAgo ?? 999))
  return jobs.slice(0, ROLES_PER_BOARD)
}

export type FeaturedJobs = {
  jobs: Job[]
  /** How many employer boards answered with at least one role. */
  boards: number
}

export async function loadFeaturedJobs(): Promise<FeaturedJobs> {
  const results = await Promise.allSettled(WELL_KNOWN_BOARDS.map((board) => boardJobs(board)))
  const jobs: Job[] = []
  let boards = 0

  for (const result of results) {
    if (result.status !== 'fulfilled' || result.value.length === 0) continue
    boards += 1
    if (jobs.length >= TOTAL_LIMIT) continue
    jobs.push(...result.value.slice(0, TOTAL_LIMIT - jobs.length))
  }

  return { jobs, boards }
}
