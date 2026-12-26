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
  CATEGORY_LINKS,
  CITY_LINKS,
  COUNTRY_LINKS,
  WORK_TYPE_LINKS,
} from '../src/lib/browseLinks'
import type { BrowseLink } from '../src/lib/browseLinks'
import { CITY_PAGES } from '../src/lib/cityPages'
import { FILTER_PAGES } from '../src/lib/filterPages'
import { FOOTER_GROUPS } from '../src/lib/footerLinks'
import { jobPath } from '../src/lib/jobPath'
import { MONETAG_ENABLED, MONETAG_TAG, isMonetagAllowed } from '../src/lib/monetag'
import { TOOL_INDEX, TOOLS } from '../src/lib/tools'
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
import type { Job } from '../src/data/jobs'
import { blogPostLinks, listPublishedBlogPosts } from './articles'
import { brandLinkHtml, escapeHtml } from './html'
import { latestJobs } from './jobsApi'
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
  return PRIVATE_PATHS.has(path) || path === '/auth/callback'
}

function canonicalUrl(page: SitePageContent): string {
  return `${SITE_ORIGIN}${page.path}`
}

/** One JSON-LD block: who runs the site, what it is, and the page itself. */
function structuredData(page: SitePageContent): unknown {
  const canonical = canonicalUrl(page)
  const website = `${SITE_ORIGIN}/#website`
  const organisation = `${SITE_ORIGIN}/#organisation`

  return {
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
  }
}

/** Browse links as plain HTML, so a crawler that reads only HTML can follow them. */
function browseLinksHtml(page: SitePageContent): string {
  if (page.key !== 'jobs') return ''
  const group = (heading: string, links: BrowseLink[]) =>
    `<h3 style="margin:22px 0 10px;font-size:15px;color:#f7f9f4">${escapeHtml(heading)}</h3><nav aria-label="${escapeHtml(heading)}" style="display:flex;flex-wrap:wrap;gap:8px">${links
      .map(
        (link) =>
          `<a href="${escapeHtml(link.href)}" style="color:#c8cec3;text-decoration:none;border:1px solid #1f2a24;border-radius:999px;padding:6px 12px;font-size:14px">${escapeHtml(link.label)}</a>`,
      )
      .join('')}</nav>`

  return `<section aria-label="Browse jobs" style="margin:0 0 30px">
    <h2 style="margin:0 0 10px;font-size:19px;color:#f7f9f4">Browse jobs</h2>
    ${group('By category', CATEGORY_LINKS)}
    ${group('By work type', WORK_TYPE_LINKS)}
    ${group('By country', COUNTRY_LINKS)}
    ${group('By city', CITY_LINKS)}
  </section>`
}

/** The site footer as plain HTML, so a crawler that reads only HTML can follow it. */
export function siteFooterHtml(): string {
  const groups = FOOTER_GROUPS.map(
    (group) => `<div>
      <h2 style="margin:0 0 8px;font-size:13px;color:#f7f9f4">${escapeHtml(group.title)}</h2>
      <ul style="list-style:none;margin:0;padding:0;display:grid;gap:8px;font-size:13px">${group.links
        .map(
          (link) =>
            `<li><a href="${escapeHtml(link.href)}" style="color:#c8cec3;text-decoration:none">${escapeHtml(link.label)}</a></li>`,
        )
        .join('')}</ul>
    </div>`,
  ).join('')

  return `<footer style="margin:36px 0 0;padding:24px 0 0;border-top:1px solid #1f2a24">
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:24px 16px">${groups}</div>
  </footer>`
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
    ${brandLinkHtml()}
    <nav style="margin:20px 0 36px;display:flex;flex-wrap:wrap;gap:16px;font-size:14px">${nav}</nav>
    <p style="margin:0 0 10px;color:#c6ff3f;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;font-weight:600">${escapeHtml(page.eyebrow)}</p>
    <h1 style="margin:0 0 14px;font-size:32px;line-height:1.15;letter-spacing:-0.02em">${escapeHtml(page.title)}</h1>
    <p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#c8cec3">${escapeHtml(page.intro)}</p>
    <ul style="list-style:none;padding:0;margin:0 0 30px;display:grid;gap:16px">${points}</ul>
    ${browseLinksHtml(page)}
    <p style="margin:0"><a href="/home" style="display:inline-block;background:#c6ff3f;color:#050505;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px">Open the job map</a></p>
    ${siteFooterHtml()}
  </div>
</div>`
}

/** Everything a page needs to fill the shell. */
export type DocumentHead = {
  path: string
  metaTitle: string
  metaDescription: string
  index: boolean
  /** A JSON-LD object. The city and blog pages bring their own. */
  jsonLd?: unknown
  /** The page text inside #root. */
  body: string
  ogType?: 'website' | 'article'
  /** Add the Monetag In-Page Push tag to the head. */
  monetag?: boolean
}

function headTags(head: DocumentHead): string {
  const canonical = `${SITE_ORIGIN}${head.path}`
  const image = `${SITE_ORIGIN}/og.png`
  const robots = head.index ? 'index, follow, max-image-preview:large, max-snippet:-1' : 'noindex, follow'
  const title = escapeHtml(head.metaTitle)
  const description = escapeHtml(head.metaDescription)

  const tags = [
    `<link rel="canonical" href="${canonical}" />`,
    `<meta name="robots" content="${robots}" />`,
    `<meta property="og:type" content="${head.ogType ?? 'website'}" />`,
    `<meta property="og:site_name" content="${SITE_NAME}" />`,
    `<meta property="og:locale" content="en_GB" />`,
    `<meta property="og:title" content="${title}" />`,
    `<meta property="og:description" content="${head.path === '/' ? 'Find remote and worldwide roles on a live job map. Salary, company and location on every card.' : description}" />`,
    `<meta property="og:url" content="${canonical}" />`,
    `<meta property="og:image" content="${image}" />`,
    `<meta property="og:image:width" content="1392" />`,
    `<meta property="og:image:height" content="752" />`,
    `<meta property="og:image:alt" content="Jobora job map showing open roles worldwide" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${head.path === '/' ? 'Jobora: Remote Jobs & Global Job Map' : title}" />`,
    `<meta name="twitter:description" content="${head.path === '/' ? 'Remote-first job board with a live world map and published salaries.' : description}" />`,
    `<meta name="twitter:image" content="${image}" />`,
  ]

  if (head.jsonLd) {
    // A "</script>" inside a title must not close the block early.
    const json = JSON.stringify(head.jsonLd).replace(/</g, '\\u003c')
    tags.push(`<script type="application/ld+json">${json}</script>`)
  }

  if (head.monetag && MONETAG_ENABLED) tags.push(MONETAG_TAG)

  return tags.join('\n    ')
}

/** Fill the shell from `dist/index.html` with this page's head and text. */
export function renderDocument(template: string, head: DocumentHead): string {
  // The shell's own head tags describe the home page. Drop the ones this page
  // replaces, so every page has one canonical link and one set of share tags.
  const cleaned = template
    .replace(/\s*<link rel="canonical"[^>]*>/g, '')
    .replace(/\s*<meta name="robots"[^>]*>/g, '')
    .replace(/\s*<meta property="og:[^"]*"[^>]*>/g, '')
    .replace(/\s*<meta name="twitter:[^"]*"[^>]*>/g, '')

  return cleaned
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeHtml(head.metaTitle)}</title>`)
    .replace(
      /<meta\s+name="description"[\s\S]*?>/,
      `<meta name="description" content="${escapeHtml(head.metaDescription)}" />`,
    )
    .replace('</head>', `  ${headTags(head)}\n  </head>`)
    .replace('<div id="root"></div>', `<div id="root">${head.body}</div>`)
}

/** The built shell, or null when the asset is missing. */
export async function readShell(request: Request, env: Env): Promise<string | null> {
  const asset = await env.ASSETS.fetch(
    new Request(new URL('/index.html', request.url).toString(), { method: 'GET' }),
  )
  if (!asset.ok) return null
  return asset.text()
}

export const HTML_HEADERS = {
  'content-type': 'text/html; charset=utf-8',
  'cache-control': 'public, max-age=0, must-revalidate',
}

export { htmlResponse }

function notFoundSearchHtml(): string {
  return `<form action="/" method="get" role="search" style="display:flex;flex-wrap:wrap;gap:8px;margin:0 0 26px;max-width:520px">
    <input type="search" name="q" placeholder="Role, company or city" aria-label="Search jobs" style="flex:1 1 200px;min-width:0;height:44px;padding:0 16px;border:1px solid #1f2a24;border-radius:999px;background:#0d1110;color:#f7f9f4;font:inherit;font-size:15px" />
    <button type="submit" style="height:44px;padding:0 20px;border:0;border-radius:999px;background:#c6ff3f;color:#050505;font:inherit;font-size:14px;font-weight:600;cursor:pointer">Search jobs</button>
  </form>`
}

function notFoundLatestHtml(jobs: Job[]): string {
  const items = jobs
    .map((job) => {
      const place = [job.city, job.country].filter(Boolean).join(', ')
      const meta = [job.company, place].filter(Boolean).join(' · ')
      return `<li style="border:1px solid #1f2a24;border-radius:12px;padding:14px;background:#0d1110"><a href="${escapeHtml(jobPath(job.id))}" style="display:block;color:#f7f9f4;text-decoration:none;font-weight:600;font-size:15px;margin-bottom:4px">${escapeHtml(job.title)}</a><span style="color:#c8cec3;font-size:13.5px;line-height:1.5">${escapeHtml(meta)}</span></li>`
    })
    .join('')
  return `<section style="margin:0 0 30px">
    <h2 style="margin:0 0 12px;font-size:19px;color:#f7f9f4">Latest jobs</h2>
    ${
      jobs.length > 0
        ? `<ul style="list-style:none;padding:0;margin:0;display:grid;gap:10px">${items}</ul>`
        : '<p style="margin:0;font-size:15px;line-height:1.6;color:#c8cec3">Open the job list to see every open role.</p>'
    }
  </section>`
}

function notFoundBody(jobs: Job[]): string {
  const nav = [
    ...SITE_PAGES.filter((page) => page.index).map((page) => ({ path: page.path, label: page.navLabel })),
    { path: TOOL_INDEX.path, label: TOOL_INDEX.navLabel },
  ]
    .map(
      (link) =>
        `<a href="${escapeHtml(link.path)}" style="color:#c8cec3;text-decoration:none">${escapeHtml(link.label)}</a>`,
    )
    .join('')

  return `<div style="min-height:100vh;background:#050505;color:#f7f9f4;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;padding:32px 20px 48px">
  <div style="max-width:760px;margin:0 auto">
    ${brandLinkHtml()}
    <nav aria-label="Site pages" style="margin:20px 0 36px;display:flex;flex-wrap:wrap;gap:16px;font-size:14px">${nav}</nav>
    <p style="margin:0 0 10px;color:#c6ff3f;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;font-weight:600">404 · Page not found</p>
    <h1 style="margin:0 0 14px;font-size:32px;line-height:1.15;letter-spacing:-0.02em">This page does not exist.</h1>
    <p style="margin:0 0 22px;font-size:16px;line-height:1.6;color:#c8cec3">The address may be old, or the page may have moved. Search open jobs or open the job list to see what is open now.</p>
    ${notFoundSearchHtml()}
    <p style="margin:0 0 30px"><a href="/" style="display:inline-block;background:#c6ff3f;color:#050505;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px;margin:0 10px 10px 0">Go to the job list</a><a href="/home" style="display:inline-block;border:1px solid #1f2a24;color:#f7f9f4;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px">Open the job map</a></p>
    ${notFoundLatestHtml(jobs)}
    ${siteFooterHtml()}
  </div>
</div>`
}

/** The shared 404 page: status 404, noindex, a search box, latest jobs and home links. */
export async function notFoundPage(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  let jobs: Job[] = []
  try {
    jobs = await latestJobs(env, 6)
  } catch {
    jobs = []
  }
  const body = notFoundBody(jobs)

  let html: string | null = null
  try {
    const template = await readShell(request, env)
    if (template) {
      html = renderDocument(template, {
        path: normalisePath(url.pathname),
        metaTitle: `Page not found | ${SITE_NAME}`,
        metaDescription:
          'This page does not exist. Search open jobs or open the Jobora job list to find your next role.',
        index: false,
        body,
      })
    }
  } catch {
    html = null
  }

  const document =
    html ??
    `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, follow" />
    <title>Page not found | ${SITE_NAME}</title>
    <meta name="description" content="This page does not exist. Search open jobs or open the Jobora job list to find your next role." />
    <link rel="icon" type="image/svg+xml" href="/logo.svg" />
    <link rel="apple-touch-icon" href="/logo.svg" />
  </head>
  <body style="margin:0">${body}</body>
</html>`

  return new Response(request.method === 'HEAD' ? null : document, {
    status: 404,
    headers: { ...HTML_HEADERS, 'x-robots-tag': 'noindex, follow' },
  })
}

/** A rendered page as a response, with the shell's HTML headers. */
function htmlResponse(request: Request, html: string): Response {
  return new Response(request.method === 'HEAD' ? null : html, { status: 200, headers: HTML_HEADERS })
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
      // Account pages keep their own address: answer with the app shell and
      // keep the page out of search results.
      const shell = await readShell(request, env)
      if (!shell) return await notFoundPage(request, env)
      const html = isMonetagAllowed(path)
        ? shell.replace('</head>', `  ${MONETAG_TAG}\n  </head>`)
        : shell
      return new Response(request.method === 'HEAD' ? null : html, {
        status: 200,
        headers: { ...HTML_HEADERS, 'x-robots-tag': 'noindex, nofollow' },
      })
    }
    return await notFoundPage(request, env)
  }

  const template = await readShell(request, env)
  if (!template) return await notFoundPage(request, env)

  // The blog page carries its posts as links, so a crawler that never runs
  // JavaScript can still reach every post.
  let extra = ''
  if (page.key === 'blog') {
    extra = blogPostLinks(await listPublishedBlogPosts(env))
  }

  const html = renderDocument(template, {
    path: page.path,
    metaTitle: page.metaTitle,
    metaDescription: page.metaDescription,
    index: page.index,
    jsonLd: structuredData(page),
    body: fallbackBody(page) + extra,
    monetag: isMonetagAllowed(page.path),
  })
  return htmlResponse(request, html)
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

function dateOnly(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return SITE_UPDATED
  return date.toISOString().slice(0, 10)
}

/**
 * Every indexable address: the fixed pages, one page per city and every
 * published blog post. A database failure only drops the post list; the rest of
 * the sitemap is still valid.
 */
export async function sitemapXml(env: Env): Promise<string> {
  const pageUrls = SITE_PAGES.filter((page) => page.index)
    .map(
      (page) => `  <url>
    <loc>${canonicalUrl(page)}</loc>
    <lastmod>${SITE_UPDATED}</lastmod>
    <changefreq>${page.changeFrequency}</changefreq>
    <priority>${page.priority.toFixed(1)}</priority>
  </url>`,
    )
    .join('\n')

  const cityUrls = CITY_PAGES.map(
    (city) => `  <url>
    <loc>${SITE_ORIGIN}${city.path}</loc>
    <lastmod>${SITE_UPDATED}</lastmod>
    <changefreq>daily</changefreq>
    <priority>0.7</priority>
  </url>`,
  ).join('\n')

  const filterUrls = FILTER_PAGES.map(
    (page) => `  <url>
    <loc>${SITE_ORIGIN}${page.path}</loc>
    <lastmod>${SITE_UPDATED}</lastmod>
    <changefreq>daily</changefreq>
    <priority>${page.priority.toFixed(1)}</priority>
  </url>`,
  ).join('\n')

  const toolPages = [TOOL_INDEX, ...TOOLS]
  const toolUrls = toolPages
    .map(
      (tool) => `  <url>\n    <loc>${SITE_ORIGIN}${tool.path}</loc>\n    <lastmod>${SITE_UPDATED}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>${tool.priority.toFixed(1)}</priority>\n  </url>`,
    )
    .join('\n')

  const posts = await listPublishedBlogPosts(env)
  const postUrls = posts
    .map(
      (post) => `  <url>
    <loc>${SITE_ORIGIN}/blog/${post.id}</loc>
    <lastmod>${dateOnly(post.updated_at)}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.5</priority>
  </url>`,
    )
    .join('\n')

  const urls = [pageUrls, toolUrls, filterUrls, cityUrls, postUrls].filter(Boolean).join('\n')

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`
}
