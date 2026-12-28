import { CITIES } from '../data/cities'
import { CATEGORY_PAGES, COUNTRY_PAGES, WORK_TYPE_PAGES } from './filterPages'

/**
 * The browse links shown in the "Browse jobs" card and in the HTML fallback of
 * the first page. Each link is a plain address, so a visitor and a search
 * engine can follow it: a category, work type or country link opens that
 * filter's own page, and a city link opens that city's own indexable page.
 */
export type BrowseLink = {
  key: string
  label: string
  href: string
}

export const CATEGORY_LINKS: BrowseLink[] = CATEGORY_PAGES.map((page) => ({
  key: page.name,
  label: page.linkLabel,
  href: page.path,
}))

export const WORK_TYPE_LINKS: BrowseLink[] = WORK_TYPE_PAGES.map((page) => ({
  key: page.name,
  label: page.linkLabel,
  href: page.path,
}))

export const COUNTRY_LINKS: BrowseLink[] = COUNTRY_PAGES.map((page) => ({
  key: page.name,
  label: page.linkLabel,
  href: page.path,
}))

export const CITY_LINKS: BrowseLink[] = CITIES.map((city) => ({
  key: city.id,
  label: `Jobs in ${city.name}`,
  href: `/jobs/${city.id}`,
}))
