/**
 * /jobs/london and the other city pages.
 *
 * The page lists the open roles that the map pins in that city. The job list
 * comes from the same read API the map uses, so the page and the map agree. A
 * search engine gets the roles as text in the HTML; a visitor gets the app.
 */
import type { Job } from '../src/data/jobs'
import {
  cityBounds,
  cityEyebrow,
  cityHeading,
  cityIntro,
  cityMetaDescription,
  cityMetaTitle,
  cityPageForPath,
  isCityJob,
  otherCityPages,
} from '../src/lib/cityPages'
import type { CityPage } from '../src/lib/cityPages'
import { normalisePath, SITE_ORIGIN } from '../src/lib/seoPages'
import { escapeHtml } from './html'
import { handleJobs } from './jobsApi'
import { htmlResponse, notFoundPage, readShell, renderDocument, siteFooterHtml } from './pages'
import type { Env } from './supabase'

/** How many roles a city page shows, and how many it reads from the API. */
const PAGE_ROLES = 120
const READ_LIMIT = 500

function postedLabel(days: number | null): string {
  if (days === null) return 'Date not published'
  if (days <= 1) return 'Posted today'
  if (days < 7) return `Posted ${days} days ago`
  if (days < 14) return 'Posted 1 week ago'
  return `Posted ${Math.round(days / 7)} weeks ago`
}

/** The roles the API pins inside the city's box, kept to this city's name. */
async function cityJobs(request: Request, env: Env, city: CityPage): Promise<Job[]> {
  const bounds = cityBounds(city)
  const url = new URL('/api/jobs', new URL(request.url).origin)
  url.searchParams.set('bbox', [bounds.west, bounds.south, bounds.east, bounds.north].map((n) => n.toFixed(2)).join(','))
  url.searchParams.set('limit', String(READ_LIMIT))

  const result = await handleJobs(new Request(url.toString(), { headers: { accept: 'application/json' } }), env)
  if (result.status !== 200) return []
  const body = result.body as { jobs?: Job[] }
  const rows = Array.isArray(body.jobs) ? body.jobs : []
  return rows.filter((job) => isCityJob(city, job.city)).slice(0, PAGE_ROLES)
}

function jsonLd(city: CityPage, jobs: Job[], metaTitle: string, metaDescription: string): unknown {
  return {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${SITE_ORIGIN}${city.path}#page`,
        url: `${SITE_ORIGIN}${city.path}`,
        name: metaTitle,
        description: metaDescription,
        inLanguage: 'en',
        about: { '@type': 'Place', name: `${city.name}, ${city.country}` },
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

function bodyHtml(city: CityPage, jobs: Job[], intro: string): string {
  const rows = jobs
    .map(
      (job) => `<li style="border-left:2px solid #c6ff3f;padding-left:14px"><strong style="display:block;color:#f7f9f4;margin-bottom:4px">${escapeHtml(job.title)}</strong><span style="color:#c8cec3;font-size:15px;line-height:1.55">${escapeHtml(job.company)} · ${escapeHtml(job.city)}, ${escapeHtml(job.country)} · ${escapeHtml(postedLabel(job.postedDaysAgo))}</span></li>`,
    )
    .join('')
  const list =
    jobs.length > 0
      ? `<ul style="list-style:none;padding:0;margin:0 0 30px;display:grid;gap:16px">${rows}</ul>`
      : '<p style="margin:0 0 30px;color:#c8cec3;line-height:1.6">No role with a map pin here right now. The job list has roles with and without a pin.</p>'

  const others = otherCityPages(city, 12)
    .map(
      (other) =>
        `<a href="${other.path}" style="color:#c8cec3;text-decoration:none">Jobs in ${escapeHtml(other.name)}</a>`,
    )
    .join('')

  return `<div style="min-height:100vh;background:#050505;color:#f7f9f4;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;padding:32px 20px 48px">
  <div style="max-width:720px;margin:0 auto">
    <a href="/home" style="display:inline-flex;align-items:center;gap:8px;color:#c6ff3f;text-decoration:none;font-weight:600;font-size:17px">jobora</a>
    <nav style="margin:20px 0 36px;display:flex;flex-wrap:wrap;gap:16px;font-size:14px">
      <a href="/home" style="color:#c8cec3;text-decoration:none">Job map</a>
      <a href="/lists" style="color:#c8cec3;text-decoration:none">Job list</a>
      <a href="/howitworks" style="color:#c8cec3;text-decoration:none">How it works</a>
      <a href="/blog" style="color:#c8cec3;text-decoration:none">Blog</a>
    </nav>
    <p style="margin:0 0 10px;color:#c6ff3f;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;font-weight:600">${escapeHtml(cityEyebrow(city))}</p>
    <h1 style="margin:0 0 14px;font-size:32px;line-height:1.15;letter-spacing:-0.02em">${escapeHtml(cityHeading(city))}</h1>
    <p style="margin:0 0 28px;font-size:16px;line-height:1.6;color:#c8cec3">${escapeHtml(intro)}</p>
    <h2 style="margin:0 0 16px;font-size:19px">Open roles in ${escapeHtml(city.name)}</h2>
    ${list}
    <p style="margin:0 0 14px"><a href="/home" style="display:inline-block;background:#c6ff3f;color:#050505;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px">Open the job map</a></p>
    <h2 style="margin:28px 0 12px;font-size:16px">Other cities</h2>
    <nav style="display:flex;flex-wrap:wrap;gap:12px 18px;font-size:14px">${others}</nav>
    ${siteFooterHtml()}
  </div>
</div>`
}

/** Answer /jobs/<city>, or null when the path is not a city page. */
export async function handleCityPage(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url)
  const path = normalisePath(url.pathname)
  if (!path.startsWith('/jobs/')) return null

  const city = cityPageForPath(path)
  if (!city) return notFoundPage(request)

  const jobs = await cityJobs(request, env, city).catch(() => [] as Job[])
  const intro = cityIntro(city, jobs.length)
  const metaTitle = cityMetaTitle(city, jobs.length)
  const metaDescription = cityMetaDescription(city, jobs.length)

  const template = await readShell(request, env)
  if (!template) return notFoundPage(request)

  const html = renderDocument(template, {
    path: city.path,
    metaTitle,
    metaDescription,
    index: true,
    jsonLd: jsonLd(city, jobs, metaTitle, metaDescription),
    body: bodyHtml(city, jobs, intro),
  })
  return htmlResponse(request, html)
}
