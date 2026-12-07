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

export interface JobRepository {
  readonly source: JobPage['source']
  query(viewport: JobViewport, filters: Filters, signal?: AbortSignal): Promise<JobPage>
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
const MAX_JOBS_PER_RESPONSE = 2500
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
}

type ApiResponse = {
  jobs?: Job[]
  total?: number
  unresolvedCount?: number
}

/**
 * Backend-backed repository. The Jobora API is expected to filter by bounding
 * box in the database (PostGIS `ST_Intersects` or a btree on lat/lng) and to
 * return only the rows inside the viewport.
 */
export function createHttpJobRepository(baseUrl: string): JobRepository {
  const root = baseUrl.replace(/\/$/, '')

  return {
    source: 'database',
    async query(viewport, filters, signal) {
      const { bounds } = viewport
      const params = new URLSearchParams({
        bbox: [bounds.west, bounds.south, bounds.east, bounds.north].map((n) => n.toFixed(4)).join(','),
        zoom: String(Math.round(viewport.zoom)),
        limit: String(MAX_JOBS_PER_RESPONSE),
      })
      for (const [key, value] of Object.entries(filters)) {
        if (typeof value === 'string' && value.trim()) params.set(key, value.trim())
        else if (value === true) params.set(key, 'true')
      }

      const response = await fetch(`${root}/jobs?${params.toString()}`, {
        signal,
        headers: { accept: 'application/json' },
      })
      if (!response.ok) throw new Error(`Job API responded with ${response.status}`)

      const data = (await response.json()) as ApiResponse
      const jobs = Array.isArray(data.jobs) ? data.jobs : []
      return {
        jobs: jobs.filter((job) => job.lat !== null && job.lng !== null),
        total: data.total ?? jobs.length,
        unresolvedCount: data.unresolvedCount ?? jobs.filter((job) => job.lat === null).length,
        source: 'database',
        fromCache: false,
      }
    },
  }
}

/**
 * `/api` is proxied to the local read API by the dev server, so live data works
 * without configuration. Point `VITE_JOBORA_API_URL` elsewhere for a deployment.
 */
const apiUrl = (import.meta.env.VITE_JOBORA_API_URL as string | undefined)?.trim() || '/api'

export const jobRepository: JobRepository = apiUrl === 'demo' ? new DemoJobRepository() : createHttpJobRepository(apiUrl)

export const demoJobRepository = new DemoJobRepository()
