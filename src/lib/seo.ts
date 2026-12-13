import { SITE_NAME, SITE_ORIGIN, normalisePath, pageForPath } from './seoPages'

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

/**
 * Keep the head in step when the visitor moves between pages. The Worker
 * already sends these tags with the first HTML; this handles a client-side
 * navigation, where the browser never asks for a new document.
 */
export function applyPageMeta(path: string): void {
  const clean = normalisePath(path)

  if (PRIVATE_PATHS.has(clean) || clean.startsWith('/auth/')) {
    document.title = SITE_NAME
    setMeta('name', 'robots', 'noindex, nofollow')
    setCanonical(null)
    return
  }

  const page = pageForPath(clean)
  if (!page) return

  const url = `${SITE_ORIGIN}${page.path}`
  document.title = page.metaTitle
  setMeta('name', 'description', page.metaDescription)
  setMeta('name', 'robots', 'index, follow')
  setMeta('property', 'og:title', page.metaTitle)
  setMeta('property', 'og:description', page.metaDescription)
  setMeta('property', 'og:url', url)
  setCanonical(url)
}
