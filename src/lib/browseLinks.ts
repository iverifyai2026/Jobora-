import { CITIES } from '../data/cities'

/**
 * The browse links shown in the "Browse jobs" card and in the HTML fallback of
 * the first page. Each link is a plain address, so a visitor and a search
 * engine can follow it: the job list reads the filter values from the address,
 * and a city link opens that city's own indexable page.
 */
export type BrowseLink = {
  key: string
  label: string
  href: string
}

export const BROWSE_CATEGORIES = [
  'Engineering',
  'Design',
  'Product',
  'Data',
  'Sales',
  'Marketing',
  'Operations',
  'Finance',
] as const

export const BROWSE_WORK_TYPES = ['Remote', 'Hybrid', 'On-site'] as const

function filterHref(key: 'role' | 'workType' | 'country', value: string): string {
  return `/?${key}=${encodeURIComponent(value)}`
}

export const CATEGORY_LINKS: BrowseLink[] = BROWSE_CATEGORIES.map((category) => ({
  key: category,
  label: `${category} jobs`,
  href: filterHref('role', category),
}))

export const WORK_TYPE_LINKS: BrowseLink[] = BROWSE_WORK_TYPES.map((type) => ({
  key: type,
  label: `${type} jobs`,
  href: filterHref('workType', type),
}))

export const COUNTRY_LINKS: BrowseLink[] = [...new Set(CITIES.map((city) => city.country))]
  .sort((a, b) => a.localeCompare(b))
  .map((country) => ({
    key: country,
    label: `Jobs in ${country}`,
    href: filterHref('country', country),
  }))

export const CITY_LINKS: BrowseLink[] = CITIES.map((city) => ({
  key: city.id,
  label: `Jobs in ${city.name}`,
  href: `/jobs/${city.id}`,
}))
