/**
 * One page per job category, work type and country:
 * /jobs/category/engineering, /jobs/work-type/remote, /jobs/country/united-kingdom.
 *
 * Each page lists the open roles that match one filter, under its own address,
 * title and description. The client renders the page; the Worker answers a
 * search engine with the same words and the same job list. The links in the
 * "Browse jobs" card point here.
 *
 * Keep the wording short. Each page owns one idea: the open roles for one
 * category, work type or country.
 */
import { CITIES } from '../data/cities'
import type { Filters } from './filters'

export type FilterPageKind = 'category' | 'work-type' | 'country'

export type FilterPage = {
  kind: FilterPageKind
  slug: string
  /** The filter value, such as "Engineering" or "United Kingdom". */
  name: string
  /** The link text in the browse card. */
  linkLabel: string
  path: string
  eyebrow: string
  priority: number
  /** The one filter that picks this page's roles. */
  filter: Partial<Filters>
}

/** How many roles a filter page shows, and how many it reads from the API. */
export const FILTER_PAGE_ROLES = 120

export const FILTER_CATEGORIES = [
  'Engineering',
  'Design',
  'Product',
  'Data',
  'Sales',
  'Marketing',
  'Operations',
  'Finance',
] as const

export const FILTER_WORK_TYPES = ['Remote', 'Hybrid', 'On-site'] as const

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

function makePage(kind: FilterPageKind, name: string): FilterPage {
  const linkLabel =
    kind === 'country' ? `Jobs in ${name}` : `${name} jobs`
  const eyebrow =
    kind === 'category'
      ? 'Jobs by category'
      : kind === 'work-type'
        ? 'Jobs by work type'
        : 'Jobs by country'
  const filter: Partial<Filters> =
    kind === 'category'
      ? { role: name }
      : kind === 'work-type'
        ? { workType: name }
        : { country: name }
  return {
    kind,
    slug: slugify(name),
    name,
    linkLabel,
    path: `/jobs/${kind}/${slugify(name)}`,
    eyebrow,
    priority: kind === 'country' ? 0.7 : 0.8,
    filter,
  }
}

export const CATEGORY_PAGES: FilterPage[] = FILTER_CATEGORIES.map((name) =>
  makePage('category', name),
)

export const WORK_TYPE_PAGES: FilterPage[] = FILTER_WORK_TYPES.map((name) =>
  makePage('work-type', name),
)

export const FILTER_COUNTRIES: string[] = [...new Set(CITIES.map((city) => city.country))].sort(
  (a, b) => a.localeCompare(b),
)

export const COUNTRY_PAGES: FilterPage[] = FILTER_COUNTRIES.map((name) =>
  makePage('country', name),
)

export const FILTER_PAGES: FilterPage[] = [
  ...CATEGORY_PAGES,
  ...WORK_TYPE_PAGES,
  ...COUNTRY_PAGES,
]

const BY_PATH = new Map(FILTER_PAGES.map((page) => [page.path, page]))

const BY_KIND: Record<FilterPageKind, FilterPage[]> = {
  category: CATEGORY_PAGES,
  'work-type': WORK_TYPE_PAGES,
  country: COUNTRY_PAGES,
}

export function filterPageForPath(path: string): FilterPage | undefined {
  return BY_PATH.get(path.replace(/\/+$/, '').toLowerCase() || '/')
}

/** The other pages of the same kind, linked from the foot of a filter page. */
export function otherFilterPages(page: FilterPage): FilterPage[] {
  return BY_KIND[page.kind].filter((entry) => entry.path !== page.path)
}

export function relatedFilterTitle(page: FilterPage): string {
  if (page.kind === 'category') return 'Other categories'
  if (page.kind === 'work-type') return 'Other work types'
  return 'Other countries'
}

function roleWord(count: number): string {
  return count === 1 ? 'role' : 'roles'
}

export function filterPageHeading(page: FilterPage): string {
  if (page.kind === 'category') return `Open ${page.name} roles.`
  if (page.kind === 'work-type') return `${page.name} jobs.`
  return `Open roles in ${page.name}.`
}

export function filterPageIntro(page: FilterPage, count: number | null): string {
  if (page.kind === 'country') {
    if (count === 0) {
      return `No open role in ${page.name} right now. Open the job map to look at the cities there.`
    }
    if (count !== null && count > 0) {
      return `${count} open ${roleWord(count)} in ${page.name}. The list shows the newest first.`
    }
    return `Open roles in ${page.name} on the Jobora job board. The newest roles come first.`
  }
  const label = page.kind === 'work-type' ? page.name.toLowerCase() : page.name
  if (count === 0) {
    return `No open ${label} job right now. Browse another way or open the job map to see more.`
  }
  if (count !== null && count > 0) {
    return `${count} open ${label} ${roleWord(count)} on Jobora. The list shows the newest first.`
  }
  return `Open ${label} jobs on the Jobora job board. The newest roles come first.`
}

export function filterPageMetaTitle(page: FilterPage, count: number | null): string {
  const base = page.kind === 'country' ? `Jobs in ${page.name}` : `${page.name} jobs`
  if (count !== null && count > 0) {
    return `${base} — ${count} open ${roleWord(count)} | Jobora`
  }
  return `${base} | Jobora`
}

export function filterPageMetaDescription(page: FilterPage, count: number | null): string {
  if (count !== null && count > 0) {
    const what =
      page.kind === 'country'
        ? `${count} open ${roleWord(count)} in ${page.name}`
        : page.kind === 'work-type'
          ? `${count} ${page.name.toLowerCase()} ${roleWord(count)}`
          : `${count} open ${page.name} ${roleWord(count)}`
    return `See ${what} on Jobora. Read the job titles, the companies and the posting date, then apply on the employer site.`
  }
  const what =
    page.kind === 'country'
      ? `open roles in ${page.name}`
      : page.kind === 'work-type'
        ? `${page.name.toLowerCase()} jobs`
        : `${page.name} jobs`
  return `Browse ${what} on Jobora. Read the job titles, the companies and the posting date, then apply on the employer site. Free to browse.`
}
