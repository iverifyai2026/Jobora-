/**
 * One page per city: /jobs/london, /jobs/berlin, and so on.
 *
 * The city list is the map's own list in src/data/cities.ts, so every city the
 * map knows has a page with its own address, title and description. The client
 * renders the page; the Worker answers a search engine with the same words and
 * the same job list.
 *
 * Keep the wording short. Each page owns one idea: the open roles in one city.
 */
import { CITIES } from '../data/cities'

export type CityPage = {
  slug: string
  name: string
  country: string
  lat: number
  lng: number
  path: string
}

/** Half the width of the box around a city centre, in degrees (about 80 km). */
const CITY_SPAN = 0.75

export const CITY_PAGES: CityPage[] = CITIES.map((city) => ({
  slug: city.id,
  name: city.name,
  country: city.country,
  lat: city.lat,
  lng: city.lng,
  path: `/jobs/${city.id}`,
}))

const BY_PATH = new Map(CITY_PAGES.map((city) => [city.path, city]))
const BY_SLUG = new Map(CITY_PAGES.map((city) => [city.slug, city]))

export function cityPageForPath(path: string): CityPage | undefined {
  return BY_PATH.get(path.replace(/\/+$/, '').toLowerCase())
}

export function cityPageBySlug(slug: string): CityPage | undefined {
  return BY_SLUG.get(slug.replace(/\/+$/, '').toLowerCase())
}

/** The box the city page asks the job API for. */
export function cityBounds(city: CityPage): { west: number; south: number; east: number; north: number } {
  const clampLat = (value: number) => Math.max(-90, Math.min(90, value))
  const clampLng = (value: number) => Math.max(-180, Math.min(180, value))
  return {
    west: clampLng(city.lng - CITY_SPAN),
    south: clampLat(city.lat - CITY_SPAN),
    east: clampLng(city.lng + CITY_SPAN),
    north: clampLat(city.lat + CITY_SPAN),
  }
}

/**
 * Compare city names without case, accents or punctuation, so "Sao Paulo"
 * matches "São Paulo" and "NEW YORK" matches "New York".
 */
export function normaliseCityName(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** True when a job's city is this page's city, not a suburb in the same box. */
export function isCityJob(city: CityPage, jobCity: string): boolean {
  const name = normaliseCityName(jobCity)
  return Boolean(name) && name === normaliseCityName(city.name)
}

export function cityEyebrow(city: CityPage): string {
  return `Jobs in ${city.country}`
}

export function cityHeading(city: CityPage): string {
  return `Open roles in ${city.name}.`
}

export function cityIntro(city: CityPage, count: number | null): string {
  if (count === 0) {
    return `No open role with a map pin in ${city.name}, ${city.country}, right now. Open the map to look at the cities near ${city.name}.`
  }
  if (count !== null && count > 0) {
    return `${count} open ${count === 1 ? 'role' : 'roles'} in ${city.name}, ${city.country}. The list shows the newest first.`
  }
  return `Open roles in ${city.name}, ${city.country}, on the Jobora job map. The newest roles come first.`
}

export function cityMetaTitle(city: CityPage, count: number | null): string {
  const base = `Jobs in ${city.name}, ${city.country}`
  if (count !== null && count > 0) {
    return `${base} — ${count} open ${count === 1 ? 'role' : 'roles'} | Jobora`
  }
  return `${base} | Jobora`
}

export function cityMetaDescription(city: CityPage, count: number | null): string {
  if (count !== null && count > 0) {
    return `See ${count} open ${count === 1 ? 'role' : 'roles'} in ${city.name} on Jobora. Read the job titles, the companies and the posting date, then apply on the employer site.`
  }
  return `Open roles in ${city.name}, ${city.country}, on the Jobora map. Browse the cities near ${city.name} and find the work that fits. Free to browse.`
}

/** The cities linked from the foot of a city page, busiest first. */
export function otherCityPages(current: CityPage, limit = 12): CityPage[] {
  return [...CITIES]
    .filter((city) => city.id !== current.slug)
    .sort((a, b) => b.companies - a.companies || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map((city) => cityPageBySlug(city.id))
    .filter((city): city is CityPage => Boolean(city))
}
