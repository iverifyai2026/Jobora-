/**
 * Monetag In-Page Push (zone 12566995).
 *
 * The tag goes into the first HTML of every page that may show ads. The Worker
 * adds it to the head; the browser app uses the same address test so a
 * client-side move to or from an excluded page does a full page load instead
 * of leaving the tag running on the new page.
 *
 * No tag on: the 404 page, /pricing, /privacy, job postings (/job/<id>) and
 * the free tools, which promise no ads.
 */
import { cityPageForPath } from './cityPages'
import { filterPageForPath } from './filterPages'

export const MONETAG_ZONE_ID = '12566995'
export const MONETAG_SCRIPT_SRC = 'https://nap5k.com/tag.min.js'

/** The exact tag from Monetag, with the zone above. */
export const MONETAG_TAG = `<script>(function(s){s.dataset.zone='${MONETAG_ZONE_ID}',s.src='${MONETAG_SCRIPT_SRC}'})([document.documentElement, document.body].filter(Boolean).pop().appendChild(document.createElement('script')))</script>`

/** Pages with fixed addresses that may load the tag. */
const ALLOWED_PATHS = new Set([
  '/',
  '/home',
  '/lists',
  '/aboutus',
  '/howitworks',
  '/blog',
  '/terms',
  '/login',
  '/signup',
  '/forgot-password',
  '/reset-password',
  '/auth/callback',
  '/dashboard',
  '/admin',
  '/admin/articles',
])

export function normaliseMonetagPath(path: string): string {
  const trimmed = path.replace(/\/+$/, '')
  return (trimmed || '/').toLowerCase()
}

/** One switch for the In-Page Push tag. Set it to true to show the ads again. */
export const MONETAG_ENABLED = false

/** True when the page at this address may load the In-Page Push tag. */
export function isMonetagAllowed(path: string): boolean {
  if (!MONETAG_ENABLED) return false
  const clean = normaliseMonetagPath(path)
  if (clean === '/pricing' || clean === '/privacy') return false
  // The free tools keep their no-ads promise.
  if (clean === '/tools' || clean.startsWith('/tools/')) return false
  // Job posting pages never show the tag.
  if (clean === '/job' || clean.startsWith('/job/')) return false
  // A blog post is allowed only when it exists. The Worker checks the post and
  // renders the 404 page (no tag) for a missing ID.
  if (clean.startsWith('/blog/')) return clean.length > '/blog/'.length
  if (ALLOWED_PATHS.has(clean)) return true
  return Boolean(filterPageForPath(clean) || cityPageForPath(clean))
}

/** True when this document was sent with the tag in its first HTML. */
export function hasMonetagTag(): boolean {
  if (typeof document === 'undefined') return false
  if (document.querySelector('script[data-zone="12566995"], script[src*="nap5k.com/tag.min.js"]')) {
    return true
  }
  // The inline tag may be present even when a blocker stops the script.
  return Array.from(document.scripts).some(
    (script) => !script.src && script.textContent?.includes(MONETAG_ZONE_ID) === true,
  )
}

/**
 * A client-side route change is safe only when the new address has the same
 * tag state as the open page. A blog post always asks the Worker, because
 * only the Worker can tell a live post from a missing one.
 */
export function needsFullPageLoad(path: string): boolean {
  const clean = normaliseMonetagPath(path)
  if (clean.startsWith('/blog/') && clean.length > '/blog/'.length) return true
  return isMonetagAllowed(clean) !== hasMonetagTag()
}
