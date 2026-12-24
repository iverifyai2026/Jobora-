import { cityMetaDescription, cityMetaTitle, cityPageForPath } from './cityPages'
import {
  filterPageForPath,
  filterPageMetaDescription,
  filterPageMetaTitle,
} from './filterPages'
import { SITE_NAME, SITE_ORIGIN, normalisePath, pageForPath } from './seoPages'
import { toolForPath } from './tools'

/** Pages behind an account stay out of the index. */
const PRIVATE_PATHS = new Set([
  '/dashboard',
  '/admin',
  '/admin/articles',
  '/login',
  '/signup',
  '/reset-password',
  '/forgot-password',
])

function setMeta(attribute: 'name' | 'property', key: string, content: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`)
  if (!tag) {
    tag = document.createElement('meta')
    tag.setAttribute(attribute, key)
    document.head.appendChild(tag)
  }
  tag.setAttribute('content', content)
}

function setCanonical(href: string | null) {
  const existing = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (!href) {
    existing?.remove()
    return
  }
  if (existing) {
    existing.setAttribute('href', href)
    return
  }
  const link = document.createElement('link')
  link.rel = 'canonical'
  link.href = href
  document.head.appendChild(link)
}

export type PageMeta = {
  title: string
  description: string
  canonical: string | null
  robots: string
}

/** Write one page's title, description, robots value, share tags and address. */
export function applyMeta(meta: PageMeta): void {
  document.title = meta.title
  if (meta.description) setMeta('name', 'description', meta.description)
  setMeta('name', 'robots', meta.robots)
  setMeta('property', 'og:title', meta.title)
  if (meta.description) setMeta('property', 'og:description', meta.description)
  setMeta('property', 'og:url', meta.canonical ?? SITE_ORIGIN)
  setCanonical(meta.canonical)
}

/**
 * Keep the head in step when the visitor moves between pages. The Worker
 * already sends these tags with the first HTML; this handles a client-side
 * navigation, where the browser never asks for a new document.
 */
export function applyPageMeta(path: string): void {
  const clean = normalisePath(path)

  if (PRIVATE_PATHS.has(clean) || clean.startsWith('/auth/')) {
    applyMeta({ title: SITE_NAME, description: '', canonical: null, robots: 'noindex, nofollow' })
    return
  }

  // A category, work type or country page has its own title even before the
  // job list arrives.
  const filterPage = filterPageForPath(clean)
  if (filterPage) {
    applyMeta({
      title: filterPageMetaTitle(filterPage, null),
      description: filterPageMetaDescription(filterPage, null),
      canonical: `${SITE_ORIGIN}${filterPage.path}`,
      robots: 'index, follow',
    })
    return
  }

  // A city page has its own title even before the job list arrives.
  const city = cityPageForPath(clean)
  if (city) {
    applyMeta({
      title: cityMetaTitle(city, null),
      description: cityMetaDescription(city, null),
      canonical: `${SITE_ORIGIN}${city.path}`,
      robots: 'index, follow',
    })
    return
  }

  // A free tool has its own title even before the tool mounts.
  const tool = toolForPath(clean)
  if (tool) {
    applyMeta({
      title: tool.metaTitle,
      description: tool.metaDescription,
      canonical: `${SITE_ORIGIN}${tool.path}`,
      robots: 'index, follow',
    })
    return
  }

  const page = pageForPath(clean)
  if (!page) return

  const url = `${SITE_ORIGIN}${page.path}`
  applyMeta({
    title: page.metaTitle,
    description: page.metaDescription,
    canonical: url,
    robots: page.index ? 'index, follow' : 'noindex, follow',
  })
}
