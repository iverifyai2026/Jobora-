/**
 * The grouped links in the site footer.
 *
 * Every link is a real address: the category, work type, country and city
 * links open the indexable job pages, and the rest open the public site pages.
 * The same groups feed the app footer and the HTML the Worker sends to a
 * search engine, so a crawler finds the link on every page.
 */
import { CITIES } from '../data/cities'
import { CATEGORY_LINKS, WORK_TYPE_LINKS } from './browseLinks'
import { COUNTRY_PAGES } from './filterPages'
import { TOOL_INDEX, TOOLS } from './tools'

export type FooterItem = {
  label: string
  href: string
}

export type FooterGroup = {
  title: string
  links: FooterItem[]
}

/** The twelve countries with the most listed companies across their cities. */
function topCountries(): FooterItem[] {
  const weight = new Map<string, number>()
  for (const city of CITIES) {
    weight.set(city.country, (weight.get(city.country) ?? 0) + city.companies)
  }
  const byName = new Map(COUNTRY_PAGES.map((page) => [page.name, page]))
  return [...weight.keys()]
    .sort((a, b) => (weight.get(b) ?? 0) - (weight.get(a) ?? 0) || a.localeCompare(b))
    .slice(0, 12)
    .map((name) => byName.get(name))
    .filter((page): page is NonNullable<typeof page> => Boolean(page))
    .map((page) => ({ label: page.linkLabel, href: page.path }))
}

/** The twelve busiest cities on the map. */
function topCities(): FooterItem[] {
  return [...CITIES]
    .sort((a, b) => b.companies - a.companies || a.name.localeCompare(b.name))
    .slice(0, 12)
    .map((city) => ({ label: `Jobs in ${city.name}`, href: `/jobs/${city.id}` }))
}

export const FOOTER_GROUPS: FooterGroup[] = [
  {
    title: 'Jobs',
    links: CATEGORY_LINKS.map((link) => ({ label: link.label, href: link.href })),
  },
  {
    title: 'Jobs by work type',
    links: WORK_TYPE_LINKS.map((link) => ({ label: link.label, href: link.href })),
  },
  {
    title: 'Jobs by country',
    links: topCountries(),
  },
  {
    title: 'Jobs by city',
    links: topCities(),
  },
  {
    title: 'Explore',
    links: [
      { label: 'All jobs', href: '/' },
      { label: 'Job map', href: '/home' },
      { label: 'Job list', href: '/lists' },
      { label: 'How it works', href: '/howitworks' },
      { label: 'Pricing', href: '/pricing' },
      { label: 'Blog', href: '/blog' },
    ],
  },
  {
    title: 'Tools',
    links: [
      { label: TOOL_INDEX.navLabel, href: TOOL_INDEX.path },
      ...TOOLS.map((tool) => ({ label: tool.navLabel, href: tool.path })),
    ],
  },
  {
    title: 'Jobora',
    links: [
      { label: 'About us', href: '/aboutus' },
      { label: 'Contact', href: 'mailto:jobora2026@gmail.com' },
      { label: 'Privacy policy', href: '/privacy' },
      { label: 'Terms of service', href: '/terms' },
    ],
  },
]
