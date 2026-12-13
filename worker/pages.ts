/**
 * The HTML for every public page.
 *
 * The built index.html is a shell: one title, one description, an empty root.
 * A search engine that reads only HTML would see the same page at every
 * address. This module fills that shell from the page list in
 * src/lib/seoPages.ts, so /home, /lists, /aboutus and the other pages each
 * answer with their own title, description, canonical link and page text.
 *
 * The page text sits inside #root. React clears it when the app mounts, so a
 * visitor with JavaScript sees the app and a crawler sees the words.
 */
import {
  PATH_ALIASES,
  SITE_EMAIL,
  SITE_NAME,
  SITE_ORIGIN,
  SITE_PAGES,
  SITE_UPDATED,
  normalisePath,
  pageForPath,
} from '../src/lib/seoPages'
import type { SitePageContent } from '../src/lib/seoPages'
import type { Env } from './supabase'

/** Pages behind an account. They are never indexed. */
const PRIVATE_PATHS = new Set([
  '/dashboard',
  '/admin',
  '/admin/articles',
  '/login',
  '/signup',
  '/reset-password',
  '/forgot-password',
])

function isPrivate(path: string): boolean {
  return PRIVATE_PATHS.has(path) || path.startsWith('/auth/')
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function canonicalUrl(page: SitePageContent): string {
  return `${SITE_ORIGIN}${page.path}`
}

/** One JSON-LD block: who runs the site, what it is, and the page itself. */
function structuredData(page: SitePageContent): string {
  const canonical = canonicalUrl(page)
  const website = `${SITE_ORIGIN}/#website`
  const organisation = `${SITE_ORIGIN}/#organisation`

  return JSON.stringify({
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Organization',
        '@id': organisation,
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/home`,
        email: SITE_EMAIL,
      },
      {
        '@type': 'WebSite',
        '@id': website,
        name: SITE_NAME,
        url: `${SITE_ORIGIN}/home`,
        inLanguage: 'en',
        publisher: { '@id': organisation },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${SITE_ORIGIN}/home?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'WebPage',
        '@id': `${canonical}#page`,
        url: canonical,
        name: page.metaTitle,
        description: page.metaDescription,
        inLanguage: 'en',
        isPartOf: { '@id': website },
      },
    ],
  })
}

function metaTags(page: SitePageContent): string {
  const canonical = canonicalUrl(page)
  const image = `${SITE_ORIGIN}/og.png`
  const robots = page.index ? 'index, follow, max-image-preview:large' : 'noindex, follow'
  const title = escapeHtml(page.metaTitle)
  const description = escapeHtml(page.metaDescription)

  return [
    `<link rel="canonical" href="${canonical}" />`,
    `<meta name="robots" content="${robots}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:locale" content="en_GB" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${description}" />`,
    `<meta property="og:url" content="${canonical}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="1392" />`,
    `<meta property="og:image:height" content="752" />`,
    `<meta property="og:image:alt" content="The Jobora job map: open roles on a world map." />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${title}" />`,
    `<meta name="twitter:description" content="${description}" />`,
    `<meta name="twitter:image" content="${image}" />`,
    `<script type="application/ld+json">${structuredData(page)}</script>`,
  ].join('\n    ')
}

/** The plain page a crawler reads: brand, menu, heading, text and links. */
function fallbackBody(page: SitePageContent): string {
  const nav = SITE_PAGES.filter((entry) => entry.index)
    .map(
      (entry) =>
        `<a href="${entry.path}" style="color:#c8cec3;text-decoration:none">${escapeHtml(entry.navLabel)}</a>`,
    )
    .join('')
  const points = page.points
    .map(
      (point) =>
        `<li style="border-left:2px solid #c6ff3f;padding-left:14px"><strong style="display:block;color:#f7f9f4;margin-bottom:4px">${escapeHtml(point.heading)}</strong><span style="color:#c8cec3;font-size:15px;line-height:1.55">${escapeHtml(point.text)}</span></li>`,
    )
    .join('')

  return `<div style="min-height:100vh;background:#050505;color:#f7f9f4;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;padding:32px 20px 48px">
  <div style="max-width:720px;margin:0 auto">
    <a href="/home" style="display:inline-flex;align-items:center;gap:8px;color:#c6ff3f;text-decoration:none;font-weight:600;font-size:17px">jobora</a>
    <nav style="margin:20px 0 36px;display:flex;flex-wrap:wrap;gap:16px;font-size:14px">${nav}</nav>
    <p style="margin:0 0 10px;color:#c6ff3f;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;font-weight:600">${escapeHtml(page.eyebrow)}</p>
    <h1 style="margin:0 0 14px;font-size:32px;line-height:1.15;letter-spacing:-0.02em">${escapeHtml(page.title)}</h1>
    <p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#c8cec3">${escapeHtml(page.intro)}</p>
    <ul style="list-style:none;padding:0;margin:0 0 30px;display:grid;gap:16px">${points}</ul>
    <p style="margin:0"><a href="/home" style="display:inline-block;background:#c6ff3f;color:#050505;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px">Open the job map</a></p>
  </div>
</div>`
}

/** Fill the shell from `dist/index.html` with this page's head and text. */
function injectPage(template: string, page: SitePageContent): string {
  return template
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(page.metaTitle)}</title>`)
    .replace(
      /<meta\s+name="description"[\s\S]*?>/,
      `<meta name="description" content="${escapeHtml(page.metaDescription)}" />`,
    )
    .replace('</head>', `  ${metaTags(page)}\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root">${fallbackBody(page)}</div>`)
}

const HTML_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'public, max-age=0, must-revalidate',
}

function notFoundPage(request: Request): Response {
  const body = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, follow" />
    <title>Page not found | ${SITE_NAME}</title>
    <meta name="description" content="This page does not exist. Open the Jobora job map to find open roles." />
  </head>
  <body style="margin:0;min-height:100vh;background:#050505;color:#f7f9f4;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;padding:48px 20px">
    <div style="max-width:560px;margin:0 auto">
      <a href="/home" style="color:#c6ff3f;text-decoration:none;font-weight:600;font-size:17px">jobora</a>
      <h1 style="margin:28px 0 12px;font-size:30px;line-height:1.2">This page does not exist.</h1>
      <p style="margin:0 0 26px;color:#c8cec3;line-height:1.6">The address may be old. Open the job map or the job list instead.</p>
      <p style="margin:0 0 26px;display:flex;flex-wrap:wrap;gap:16px;font-size:15px">
        <a href="/home" style="color:#c6ff3f;text-decoration:none">Job map</a>
        <a href="/lists" style="color:#c6ff3f;text-decoration:none">Job list</a>
      </p>
      <p style="margin:0"><a href="/home" style="display:inline-block;background:#c6ff3f;color:#050505;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px">Open the job map</a></p>
    </div>
  </body>
</html>`

  return new Response(request.method === 'HEAD' ? null : body, {
    status: 404,
    headers: { ...HTML_HEADERS, 'x-robots-tag': 'noindex, follow' },
  })
}

/** Answer a page request, or null when the path is not a page. */
export async function handlePage(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url)
  const path = normalisePath(url.pathname)

  const target = PATH_ALIASES[path]
  if (target) {
    return new Response(null, {
      status: 301,
      headers: { location: `${SITE_ORIGIN}${target}${url.search}`, 'cache-control': 'public, max-age=3600' },
    })
  }

  const page = pageForPath(path)
  if (!page) {
    if (isPrivate(path)) {
      const response = await env.ASSETS.fetch(request)
      const copy = new Response(request.method === 'HEAD' ? null : response.body, response)
      copy.headers.set('x-robots-tag', 'noindex, nofollow')
      return copy
    }
    return notFoundPage(request)
  }

  const asset = await env.ASSETS.fetch(
    new Request(new URL('/index.html', url).toString(), { method: 'GET' }),
  )
  if (!asset.ok) return asset

  const html = injectPage(await asset.text(), page)
  return new Response(request.method === 'HEAD' ? null : html, { status: 200, headers: HTML_HEADERS })
}

export function robotsTxt(): string {
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /dashboard',
    'Disallow: /admin',
    'Disallow: /login',
    'Disallow: /signup',
    'Disallow: /reset-password',
    'Disallow: /forgot-password',
    'Disallow: /auth/',
    '',
    `Sitemap: ${SITE_ORIGIN}/sitemap.xml`,
    '',
  ].join('\n')
}

export function sitemapXml(): string {
  const urls = SITE_PAGES.filter((page) => page.index)
    .map(
      (page) => `  <url>
    <loc>${canonicalUrl(page)}</loc>
    <lastmod>${SITE_UPDATED}</lastmod>
    <changefreq>${page.changeFrequency}</changefreq>
    <priority>${page.priority.toFixed(1)}</priority>
  </url>`,
    )
    .join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`
}
