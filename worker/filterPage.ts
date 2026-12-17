/**
 * /jobs/category/engineering, /jobs/work-type/remote, /jobs/country/... and the
 * other filter pages.
 *
 * The page lists the open roles that match one filter. The job list comes from
 * the same read API the job list page uses, so the two agree. A search engine
 * gets the roles as text in the HTML; a visitor gets the app.
 */
import type { Job } from '../src/data/jobs'
import {
  FILTER_PAGE_ROLES,
  filterPageForPath,
  filterPageHeading,
  filterPageIntro,
  filterPageMetaDescription,
  filterPageMetaTitle,
  otherFilterPages,
  relatedFilterTitle,
} from '../src/lib/filterPages'
import type { FilterPage } from '../src/lib/filterPages'
import { isEnglishListing } from '../src/lib/language'
import { normalisePath, SITE_ORIGIN } from '../src/lib/seoPages'
import { escapeHtml } from './html'
import { handleJobs } from './jobsApi'
import { htmlResponse, notFoundPage, readShell, renderDocument, siteFooterHtml } from './pages'
import type { Env } from './supabase'

const PREFIXES = ['/jobs/category/', '/jobs/work-type/', '/jobs/country/']

function postedLabel(days: number | null): string {
  if (days === null) return 'Date not published'
  if (days <= 1) return 'Posted today'
  if (days < 7) return `Posted ${days} days ago`
  if (days < 14) return 'Posted 1 week ago'
  return `Posted ${Math.round(days / 7)} weeks ago`
}

/** The English roles that match the page's filter, newest first. */
async function filterJobs(request: Request, env: Env, page: FilterPage): Promise<Job[]> {
  const url = new URL('/api/jobs', new URL(request.url).origin)
  url.searchParams.set('list', 'true')
  url.searchParams.set('limit', '300')
  for (const [key, value] of Object.entries(page.filter)) {
    if (typeof value === 'string' && value) url.searchParams.set(key, value)
  }

  const result = await handleJobs(new Request(url.toString(), { headers: { accept: 'application/json' } }), env)
  if (result.status !== 200) return []
  const body = result.body as { jobs?: Job[] }
  const rows = Array.isArray(body.jobs) ? body.jobs : []
  return rows.filter(isEnglishListing).slice(0, FILTER_PAGE_ROLES)
}

function jsonLd(page: FilterPage, jobs: Job[], metaTitle: string, metaDescription: string): unknown {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${SITE_ORIGIN}${page.path}#page`,
        url: `${SITE_ORIGIN}${page.path}`,
        name: metaTitle,
        description: metaDescription,
        inLanguage: 'en',
        mainEntity: {
          '@type': 'ItemList',
          numberOfItems: jobs.length,
          itemListElement: jobs.slice(0, 60).map((job, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            name: `${job.title} — ${job.company}`,
          })),
        },
      },
    ],
  }
}

function bodyHtml(page: FilterPage, jobs: Job[], intro: string): string {
  const rows = jobs
    .map(
      (job) => `<li style="border-left:2px solid #c6ff3f;padding-left:14px"><strong style="display:block;color:#f7f9f4;margin-bottom:4px">${escapeHtml(job.title)}</strong><span style="color:#c8cec3;font-size:15px;line-height:1.55">${escapeHtml(job.company)} · ${escapeHtml(job.city)}, ${escapeHtml(job.country)} · ${escapeHtml(postedLabel(job.postedDaysAgo))}</span></li>`,
    )
    .join('')
  const list =
    jobs.length > 0
      ? `<ul style="list-style:none;padding:0;margin:0 0 30px;display:grid;gap:16px">${rows}</ul>`
      : '<p style="margin:0 0 30px;color:#c8cec3;line-height:1.6">No open role for this choice right now. The job list has every role.</p>'

  const others = otherFilterPages(page)
    .map(
      (other) =>
        `<a href="${other.path}" style="color:#c8cec3;text-decoration:none">${escapeHtml(other.linkLabel)}</a>`,
    )
    .join('')

  return `<div style="min-height:100vh;background:#050505;color:#f7f9f4;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;padding:32px 20px 48px">
  <div style="max-width:720px;margin:0 auto">
    <a href="/home" style="display:inline-flex;align-items:center;gap:8px;color:#c6ff3f;text-decoration:none;font-weight:600;font-size:17px">jobora</a>
    <nav style="margin:20px 0 36px;display:flex;flex-wrap:wrap;gap:16px;font-size:14px">
      <a href="/" style="color:#c8cec3;text-decoration:none">All jobs</a>
      <a href="/home" style="color:#c8cec3;text-decoration:none">Job map</a>
      <a href="/lists" style="color:#c8cec3;text-decoration:none">Job list</a>
      <a href="/howitworks" style="color:#c8cec3;text-decoration:none">How it works</a>
      <a href="/blog" style="color:#c8cec3;text-decoration:none">Blog</a>
    </nav>
    <p style="margin:0 0 10px;color:#c6ff3f;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;font-weight:600">${escapeHtml(page.eyebrow)}</p>
    <h1 style="margin:0 0 14px;font-size:32px;line-height:1.15;letter-spacing:-0.02em">${escapeHtml(filterPageHeading(page))}</h1>
    <p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#c8cec3">${escapeHtml(intro)}</p>
    <h2 style="margin:0 0 16px;font-size:19px">Open roles</h2>
    ${list}
    <p style="margin:0 0 14px"><a href="/home" style="display:inline-block;background:#c6ff3f;color:#050505;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px">Open the job map</a></p>
    <h2 style="margin:28px 0 12px;font-size:16px">${escapeHtml(relatedFilterTitle(page))}</h2>
    <nav style="display:flex;flex-wrap:wrap;gap:12px 18px;font-size:14px">${others}</nav>
    ${siteFooterHtml()}
  </div>
</div>`
}

/** Answer /jobs/category/<slug>, /jobs/work-type/<slug> or /jobs/country/<slug>. */
export async function handleFilterPage(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url)
  const path = normalisePath(url.pathname)
  if (!PREFIXES.some((prefix) => path.startsWith(prefix))) return null

  const page = filterPageForPath(path)
  if (!page) return notFoundPage(request)

  const jobs = await filterJobs(request, env, page).catch(() => [] as Job[])
  const intro = filterPageIntro(page, jobs.length)
  const metaTitle = filterPageMetaTitle(page, jobs.length)
  const metaDescription = filterPageMetaDescription(page, jobs.length)

  const template = await readShell(request, env)
  if (!template) return notFoundPage(request)

  const html = renderDocument(template, {
    path: page.path,
    metaTitle,
    metaDescription,
    index: true,
    jsonLd: jsonLd(page, jobs, metaTitle, metaDescription),
    body: bodyHtml(page, jobs, intro),
  })
  return htmlResponse(request, html)
}
