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

/**
 * A card stands for one city when the visitor is close, and for a whole country
 * when the map is zoomed out, so a country with many busy cities shows one card
 * with all of its roles instead of a pile of city cards.
 */
export type CardScope = 'city' | 'country'

export type CityGroup = {
  key: string
  name: string
  country: string
  count: number
  lat: number
  lng: number
  photo: string
  scope: CardScope
}

/**
 * Cities kept ready as cards. Only the ones that fit on screen are drawn, so a
 * large pool gives every continent a card when the visitor turns the globe.
 */
export const MAX_CITY_CARDS = 200

/**
 * Countries kept ready as cards. The card set is one per country in view, and
 * every country of the world always fits this pool.
 */
export const MAX_COUNTRY_CARDS = 250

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

/** The key that ties a job to its country card. */
export function countryKey(job: Job): string {
  return job.country.trim().toLowerCase()
}

/** True when a job belongs to the group behind an open card. */
export function groupHasJob(job: Job, group: CityGroup): boolean {
  if (group.scope === 'country') return countryKey(job) === group.key
  return cityKey(job) === group.key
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

type Bucket = { name: string; country: string; lats: number[]; lngs: number[] }

/** Turn collected coordinates into cards, busiest first. */
function groupsFromBuckets(buckets: Map<string, Bucket>, scope: CardScope): CityGroup[] {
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
      scope,
    })
  }
  groups.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
  return groups
}

/**
 * Keep the pool small enough to stay fast: a coarse grid lets one busy region
 * offer only its busiest card, so every continent keeps a card in the pool.
 */
function pool(groups: CityGroup[], limit: number): CityGroup[] {
  if (groups.length <= limit) return groups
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

/**
 * Group the jobs on screen by city. Cities with the most roles come first; the
 * card is placed at the middle of that city's markers so it points at the jobs
 * it counts.
 */
export function groupJobsByCity(jobs: Job[], limit = MAX_CITY_CARDS): CityGroup[] {
  const buckets = new Map<string, Bucket>()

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

  return pool(groupsFromBuckets(buckets, 'city'), limit)
}

/**
 * Group the jobs on screen by country, for the zoomed-out map. Each country is
 * one card with the total of its roles, placed at the middle of those roles, so
 * the card points at the country it counts.
 */
export function groupJobsByCountry(jobs: Job[], limit = MAX_COUNTRY_CARDS): CityGroup[] {
  const buckets = new Map<string, Bucket>()

  for (const job of jobs) {
    // A record without coordinates cannot place a country card.
    if (job.lat === null || job.lng === null) continue
    const country = job.country.trim()
    if (!country) continue
    const key = countryKey(job)
    const bucket = buckets.get(key)
    if (bucket) {
      bucket.lats.push(job.lat)
      bucket.lngs.push(job.lng)
    } else {
      buckets.set(key, { name: country, country, lats: [job.lat], lngs: [job.lng] })
    }
  }

  // Every country in view keeps its card, so no cell pooling is used here.
  return groupsFromBuckets(buckets, 'country').slice(0, limit)
}
