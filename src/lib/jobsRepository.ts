import { DEMO_JOBS } from '../data/jobs'
import type { Job } from '../data/jobs'
import { matchesJob } from './filters'
import type { Filters } from './filters'

/**
 * The map and the job database are deliberately separate concerns.
 *
 * The map asks this repository for the jobs that fall inside the current
 * viewport; the repository owns retrieval, filtering and coordinates. Today the
 * app ships with a viewport-aware in-memory implementation over demonstration
 * records, and an HTTP implementation that talks to the Jobora backend when
 * `VITE_JOBORA_API_URL` is configured. Nothing above this boundary knows which
 * one is active.
 */

/** The whole sphere, used while the map is zoomed out enough to show it. */
const WORLD: Bounds = { west: -180, south: -90, east: 180, north: 90 }

export type Bounds = {
  west: number
  south: number
  east: number
  north: number
}

export type JobViewport = {
  bounds: Bounds
  zoom: number
}

export type JobPage = {
  jobs: Job[]
  /** Every match for the filters, including jobs outside the viewport. */
  total: number
  /** Matches that have no coordinates yet and therefore cannot be mapped. */
  unresolvedCount: number
  source: 'database' | 'demo'
  fromCache: boolean
}

/**
 * How many roles the list view holds. Three hundred is enough to browse and
 * small enough to arrive in one answer.
 */
export const JOB_LIST_LIMIT = 300

export interface JobRepository {
  readonly source: JobPage['source']
  query(viewport: JobViewport, filters: Filters, signal?: AbortSignal): Promise<JobPage>
  /**
   * The newest matches for the filters, from everywhere and with or without
   * coordinates. The list view uses it in place of the globe.
   */
  list(filters: Filters, signal?: AbortSignal): Promise<JobPage>
}

/* ------------------------------------------------------------------ *
 * Geocoding seam
 *
 * Jobs without coordinates stay unresolved (they are never placed at an
 * arbitrary point). When a geocoder is available — OpenStreetMap Nominatim on
 * a self-hosted instance, for example — implement this interface and call it
 * from a backend job. This initial build ships the "not configured" provider.
 * ------------------------------------------------------------------ */

export type GeoPoint = { lat: number; lng: number }

export type GeocodeInput = {
  city?: string
  country?: string
  address?: string
}

export interface Geocoder {
  readonly id: string
  readonly configured: boolean
  geocode(input: GeocodeInput): Promise<GeoPoint | null>
}

export const unresolvedGeocoder: Geocoder = {
  id: 'unconfigured',
  configured: false,
  async geocode() {
    return null
  },
}

/* ------------------------------------------------------------------ */

function normalizeLng(lng: number): number {
  return ((((lng + 180) % 360) + 360) % 360) - 180
}

/** Wrap-aware point-in-bounds test; the map can show copies across the antimeridian. */
export function containsPoint(bounds: Bounds, lng: number, lat: number): boolean {
  if (lat < bounds.south || lat > bounds.north) return false
  const span = bounds.east - bounds.west
  if (span >= 360) return true
  const offset = (((normalizeLng(lng) - bounds.west) % 360) + 360) % 360
  return offset <= span
}

function cacheKey(viewport: JobViewport, filters: Filters): string {
  const { bounds } = viewport
  const bbox = [bounds.west, bounds.south, bounds.east, bounds.north]
    .map((value) => value.toFixed(1))
    .join(',')
  const zoom = Math.round(viewport.zoom)
  return `${bbox}|${zoom}|${JSON.stringify(filters)}`
}

const MAX_CACHE_ENTRIES = 48
const MAX_JOBS_PER_RESPONSE = 10000
const SIMULATED_LATENCY_MS = 60

class DemoJobRepository implements JobRepository {
  readonly source = 'demo' as const
  private readonly cache = new Map<string, JobPage>()

  async query(viewport: JobViewport, filters: Filters, signal?: AbortSignal): Promise<JobPage> {
    const key = cacheKey(viewport, filters)
    const cached = this.cache.get(key)
    if (cached) {
      // Refresh recency for the tiny LRU.
      this.cache.delete(key)
      this.cache.set(key, cached)
      return { ...cached, fromCache: true }
    }

    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, SIMULATED_LATENCY_MS)
      signal?.addEventListener('abort', () => {
        clearTimeout(timer)
        resolve()
      }, { once: true })
    })
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')

    let total = 0
    let unresolvedCount = 0
    const jobs: Job[] = []

    for (const job of DEMO_JOBS) {
      if (!matchesJob(job, filters)) continue
      total += 1
      if (job.lat === null || job.lng === null) {
        unresolvedCount += 1
        continue
      }
      if (!containsPoint(viewport.bounds, job.lng, job.lat)) continue
      if (jobs.length < MAX_JOBS_PER_RESPONSE) jobs.push(job)
    }

    const page: JobPage = { jobs, total, unresolvedCount, source: 'demo', fromCache: false }
    this.cache.set(key, page)
    if (this.cache.size > MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value
      if (oldest !== undefined) this.cache.delete(oldest)
    }
    return page
  }

  async list(filters: Filters, signal?: AbortSignal): Promise<JobPage> {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, SIMULATED_LATENCY_MS)
      signal?.addEventListener('abort', () => {
        clearTimeout(timer)
        resolve()
      }, { once: true })
    })
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')

    const matched = DEMO_JOBS.filter((job) => matchesJob(job, filters))
    const jobs = [...matched]
      .sort(
        (a, b) =>
          (a.postedDaysAgo ?? 999) - (b.postedDaysAgo ?? 999) || a.title.localeCompare(b.title),
      )
      .slice(0, JOB_LIST_LIMIT)

    return {
      jobs,
      total: matched.length,
      unresolvedCount: matched.filter((job) => job.lat === null || job.lng === null).length,
      source: 'demo',
      fromCache: false,
    }
  }
}

type ApiResponse = {
  jobs?: Job[]
  total?: number
  unresolvedCount?: number
}

/**
 * How many rows to ask for. A world view needs fewer dots than a street view,
 * and a smaller answer arrives sooner and clusters faster.
 */
function limitForZoom(zoom: number): number {
  // The first load of the globe carries the full 10,000-role set; closer
  // views keep a smaller, faster answer.
  if (zoom < 3) return 10_000
  if (zoom < 6) return 5_000
  return 2_500
}

/**
 * Round the viewport to a coarse grid so a small pan or zoom reuses the same
 * request, the same browser cache entry and the same edge cache entry. The box
 * only ever grows, so no job inside the frame is dropped.
 */
function snapBounds(bounds: Bounds, zoom: number): Bounds {
  const step = zoom < 4 ? 4 : zoom < 7 ? 1 : 0.25
  const clampLat = (value: number) => Math.max(-90, Math.min(90, value))
  const clampLng = (value: number) => Math.max(-180, Math.min(180, value))
  const down = (value: number) => Math.floor(value / step) * step
  const up = (value: number) => Math.ceil(value / step) * step
  const west = clampLng(bounds.west)
  const east = clampLng(bounds.east)
  const south = clampLat(bounds.south)
  const north = clampLat(bounds.north)
  return {
    west: down(west),
    south: down(south),
    east: up(east >= 180 ? 180 : east),
    north: up(north >= 90 ? 90 : north),
  }
}

const PAGE_CACHE_ENTRIES = 60

/**
 * Backend-backed repository. The Jobora API filters by bounding box in the
 * database and returns only the rows inside the viewport.
 *
 * Answers are kept in a small LRU: panning back to a place you just looked at
 * is instant, and no request leaves the tab.
 */
export function createHttpJobRepository(baseUrl: string): JobRepository {
  const root = baseUrl.replace(/\/$/, '')
  const cache = new Map<string, JobPage>()
  // Two consumers can ask for the same view in the same moment (the first
  // render and the camera's first move); they share one network request.
  const pending = new Map<string, Promise<JobPage>>()

  async function fetchPage(query: string, keepUnmapped = false): Promise<JobPage> {
    const response = await fetch(`${root}/jobs?${query}`, { headers: { accept: 'application/json' } })
    if (!response.ok) throw new Error(`Job API responded with ${response.status}`)

    const data = (await response.json()) as ApiResponse
    const jobs = Array.isArray(data.jobs) ? data.jobs : []
    const page: JobPage = {
      jobs: keepUnmapped ? jobs : jobs.filter((job) => job.lat !== null && job.lng !== null),
      total: data.total ?? jobs.length,
      unresolvedCount: data.unresolvedCount ?? jobs.filter((job) => job.lat === null).length,
      source: 'database',
      fromCache: false,
    }
    cache.set(query, page)
    if (cache.size > PAGE_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value
      if (oldest !== undefined) cache.delete(oldest)
    }
    return page
  }

  /** Filters travel as query values; the Worker reads them by name. */
  function filterParams(filters: Filters): URLSearchParams {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(filters)) {
      if (typeof value === 'string' && value.trim()) params.set(key, value.trim())
      else if (value === true) params.set(key, 'true')
    }
    return params
  }

  async function pageFor(query: string, keepUnmapped: boolean, signal?: AbortSignal): Promise<JobPage> {
    const cached = cache.get(query)
    if (cached) {
      cache.delete(query)
      cache.set(query, cached)
      return { ...cached, fromCache: true }
    }

    let request = pending.get(query)
    if (!request) {
      request = fetchPage(query, keepUnmapped)
      pending.set(query, request)
      void request.finally(() => pending.delete(query)).catch(() => {})
    }

    const page = await request
    // A shared answer can outlive the caller that gave up on it.
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    return { ...page }
  }

  return {
    source: 'database',
    async list(filters, signal) {
      const params = filterParams(filters)
      params.set('list', 'true')
      params.set('limit', String(JOB_LIST_LIMIT))
      return pageFor(params.toString(), true, signal)
    },
    async query(viewport, filters, signal) {
      // Below zoom 3 the whole globe is in frame, so one world answer serves
      // every rotation and zoom-out: spinning the globe refetches nothing.
      const isWorld = viewport.zoom < 3
      const zoom = isWorld ? 2 : Math.round(viewport.zoom)
      const box = isWorld ? WORLD : snapBounds(viewport.bounds, viewport.zoom)
      const params = filterParams(filters)
      params.set('bbox', [box.west, box.south, box.east, box.north].map((n) => n.toFixed(2)).join(','))
      params.set('zoom', String(zoom))
      params.set('limit', String(limitForZoom(zoom)))

      return pageFor(params.toString(), false, signal)
    },
  }
}

/**
 * `/api` is proxied to the local read API by the dev server, so live data works
 * without configuration. Point `VITE_JOBORA_API_URL` elsewhere for a deployment.
 */
const apiUrl = (import.meta.env.VITE_JOBORA_API_URL as string | undefined)?.trim() || '/api'

/**
 * Roles from the public job boards of well-known employers. The API reads them
 * server-side, so no key and no third-party call happens in the browser.
 */
export async function fetchFeaturedJobs(signal?: AbortSignal): Promise<Job[]> {
  if (apiUrl === 'demo') return []
  try {
    const response = await fetch(`${apiUrl}/featured`, {
      headers: { accept: 'application/json' },
      signal,
    })
    if (!response.ok) return []
    const data = (await response.json()) as { jobs?: Job[] }
    return Array.isArray(data.jobs) ? data.jobs : []
  } catch {
    // The rest of the board still works when this feed is down.
    return []
  }
}

export const jobRepository: JobRepository = apiUrl === 'demo' ? new DemoJobRepository() : createHttpJobRepository(apiUrl)

export const demoJobRepository = new DemoJobRepository()
