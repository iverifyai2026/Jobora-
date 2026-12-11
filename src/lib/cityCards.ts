import city1 from '../assets/cities/city-1.webp'
import city2 from '../assets/cities/city-2.webp'
import city3 from '../assets/cities/city-3.webp'
import city4 from '../assets/cities/city-4.webp'
import city5 from '../assets/cities/city-5.webp'
import city6 from '../assets/cities/city-6.webp'
import type { Job } from '../data/jobs'
import { formatNumber } from './filters'

/**
 * City cards sit over the globe when the map is zoomed out: one small card per
 * city, with a photograph, the city name and the number of open roles there.
 *
 * The photographs are generic city scenes from the app itself, not photos of
 * the named city, so no card ever claims a picture is a real place. Each city
 * always gets the same picture, so the map does not shuffle while the visitor
 * pans it.
 */
const CITY_PHOTOS = [city1, city2, city3, city4, city5, city6]

export type CityGroup = {
  key: string
  name: string
  country: string
  count: number
  lat: number
  lng: number
  photo: string
}

/**
 * Cities kept ready as cards. Only the ones that fit on screen are drawn, so a
 * large pool gives every continent a card when the visitor turns the globe.
 */
export const MAX_CITY_CARDS = 200

/**
 * Cities are pooled by a coarse grid first, so one busy region cannot take
 * every slot: each cell offers its busiest city to the pool.
 */
const CELL_DEGREES = 6

function hash(value: string): number {
  let h = 2166136261
  for (let i = 0; i < value.length; i += 1) {
    h ^= value.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function cityPhoto(key: string): string {
  return CITY_PHOTOS[hash(key) % CITY_PHOTOS.length]
}

/** The key that ties a job to its city card. */
export function cityKey(job: Job): string {
  return job.cityId || `${job.city}-${job.country}`
}

/** "1 job" / "34 jobs", with thousands separated. */
export function jobCountLabel(count: number): string {
  return `${formatNumber(count)} ${count === 1 ? 'job' : 'jobs'}`
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0 ? (sorted[middle - 1] + sorted[middle]) / 2 : sorted[middle]
}

/**
 * Group the jobs on screen by city. Cities with the most roles come first; the
 * card is placed at the middle of that city's markers so it points at the jobs
 * it counts.
 */
export function groupJobsByCity(jobs: Job[], limit = MAX_CITY_CARDS): CityGroup[] {
  const buckets = new Map<string, { name: string; country: string; lats: number[]; lngs: number[] }>()

  for (const job of jobs) {
    // A record without coordinates or a city name cannot be a city card.
    if (job.lat === null || job.lng === null) continue
    if (!job.city.trim()) continue
    const key = cityKey(job)
    const bucket = buckets.get(key)
    if (bucket) {
      bucket.lats.push(job.lat)
      bucket.lngs.push(job.lng)
    } else {
      buckets.set(key, { name: job.city, country: job.country, lats: [job.lat], lngs: [job.lng] })
    }
  }

  const groups: CityGroup[] = []
  for (const [key, bucket] of buckets) {
    groups.push({
      key,
      name: bucket.name,
      country: bucket.country,
      count: bucket.lats.length,
      lat: median(bucket.lats),
      lng: median(bucket.lngs),
      photo: cityPhoto(key),
    })
  }

  groups.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

  const kept: CityGroup[] = []
  const cells = new Set<string>()
  for (const group of groups) {
    if (kept.length >= limit) break
    const cell = `${Math.floor(group.lat / CELL_DEGREES)}:${Math.floor(group.lng / CELL_DEGREES)}`
    if (cells.has(cell)) continue
    cells.add(cell)
    kept.push(group)
  }
  return kept
}
