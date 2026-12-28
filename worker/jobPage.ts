/**
 * /job/<id>: one job page, or a 410 page when the job closed.
 *
 * A live job answers with its title, company, place, salary and similar jobs.
 * A removed or expired job answers with status 410 and the text "This job is
 * no longer available", plus similar open jobs. An unknown ID answers with the
 * shared 404 page. React renders the same content in the browser.
 */
import type { Job } from '../src/data/jobs'
import { brandLinkHtml, escapeHtml } from './html'
import { jobIdFromPath, jobPath } from '../src/lib/jobPath'
import { SITE_ORIGIN, normalisePath } from '../src/lib/seoPages'
import { findJobById, latestJobs } from './jobsApi'
import { HTML_HEADERS, notFoundPage, readShell, renderDocument, siteFooterHtml } from './pages'
import type { Env } from './supabase'

const NAV: { label: string; href: string }[] = [
  { label: 'Job map', href: '/home' },
  { label: 'Job list', href: '/lists' },
  { label: 'All jobs', href: '/' },
  { label: 'Tools', href: '/tools' },
  { label: 'Blog', href: '/blog' },
]

function navHtml(): string {
  const links = NAV.map(
    (link) =>
      `<a href="${escapeHtml(link.href)}" style="color:#c8cec3;text-decoration:none">${escapeHtml(link.label)}</a>`,
  ).join('')
  return `<nav aria-label="Site pages" style="margin:20px 0 36px;display:flex;flex-wrap:wrap;gap:16px;font-size:14px">${links}</nav>`
}

function searchFormHtml(): string {
  return `<form action="/" method="get" role="search" style="display:flex;flex-wrap:wrap;gap:8px;margin:0 0 26px;max-width:520px">
    <input type="search" name="q" placeholder="Role, company or city" aria-label="Search jobs" style="flex:1 1 200px;min-width:0;height:44px;padding:0 16px;border:1px solid #1f2a24;border-radius:999px;background:#0d1110;color:#f7f9f4;font:inherit;font-size:15px" />
    <button type="submit" style="height:44px;padding:0 20px;border:0;border-radius:999px;background:#c6ff3f;color:#050505;font:inherit;font-size:14px;font-weight:600;cursor:pointer">Search jobs</button>
  </form>`
}

function placeOf(job: Job): string {
  return [job.city, job.country].filter(Boolean).join(', ')
}

function postedLabel(days: number | null): string {
  if (days === null) return 'Date not published'
  if (days <= 1) return 'Posted today'
  if (days < 7) return `Posted ${days} days ago`
  if (days < 14) return 'Posted 1 week ago'
  return `Posted ${Math.round(days / 7)} weeks ago`
}

function pageShell(inner: string): string {
  return `<div style="min-height:100vh;background:#050505;color:#f7f9f4;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;padding:32px 20px 48px">
  <div style="max-width:760px;margin:0 auto">
    ${brandLinkHtml()}
    ${navHtml()}
    ${inner}
    ${siteFooterHtml()}
  </div>
</div>`
}

function jobLinksHtml(jobs: Job[]): string {
  if (jobs.length === 0) {
    return '<p style="margin:0;font-size:15px;line-height:1.6;color:#c8cec3">Open the job list to see every open role.</p>'
  }
  const items = jobs
    .map((job) => {
      const place = placeOf(job)
      const meta = [job.company, place].filter(Boolean).join(' · ')
      return `<li style="border:1px solid #1f2a24;border-radius:12px;padding:14px;background:#0d1110"><a href="${escapeHtml(jobPath(job.id))}" style="display:block;color:#f7f9f4;text-decoration:none;font-weight:600;font-size:15px;margin-bottom:4px">${escapeHtml(job.title)}</a><span style="color:#c8cec3;font-size:13.5px;line-height:1.5">${escapeHtml(meta)}</span></li>`
    })
    .join('')
  return `<ul style="list-style:none;padding:0;margin:0;display:grid;gap:10px">${items}</ul>`
}

function similarSection(jobs: Job[]): string {
  return `<section style="margin:0 0 30px">
    <h2 style="margin:0 0 12px;font-size:19px;color:#f7f9f4">Similar jobs</h2>
    ${jobLinksHtml(jobs)}
  </section>`
}

function factHtml(label: string, value: string): string {
  return `<div style="padding:14px;border:1px solid #1f2a24;border-radius:12px;background:#0d1110"><span style="display:block;margin-bottom:4px;font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#8f958a">${escapeHtml(label)}</span><strong style="display:block;font-size:15px;line-height:1.4;color:#f7f9f4">${escapeHtml(value)}</strong></div>`
}

function liveBodyHtml(job: Job, similar: Job[]): string {
  const place = placeOf(job)
  const facts = [
    factHtml('Company', job.company),
    factHtml('Location', place || 'Location not published'),
    factHtml('Salary', job.salary ?? 'Not disclosed'),
    factHtml('Work type', job.workArrangement ?? 'Not published'),
    factHtml('Employment', job.employmentType ?? 'Not published'),
    factHtml('Posted', postedLabel(job.postedDaysAgo)),
  ].join('')

  return pageShell(`
    <p style="margin:0 0 10px;color:#c6ff3f;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;font-weight:600">${escapeHtml(job.company)}</p>
    <h1 style="margin:0 0 14px;font-size:32px;line-height:1.15;letter-spacing:-0.02em">${escapeHtml(job.title)}</h1>
    <p style="margin:0 0 22px;font-size:16px;line-height:1.6;color:#c8cec3">${escapeHtml(place || 'Location not published')}${job.workArrangement ? ` · ${escapeHtml(job.workArrangement)}` : ''}${job.salary ? ` · ${escapeHtml(job.salary)}` : ''}</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:0 0 24px">${facts}</div>
    <p style="margin:0 0 12px;font-size:15px;line-height:1.65;color:#c8cec3">Sign in or create a free account on Jobora to see the apply link and send your application on the employer site.</p>
    <p style="margin:0 0 30px"><a href="/signup" style="display:inline-block;background:#c6ff3f;color:#050505;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px;margin:0 10px 10px 0">Create a free account</a><a href="/" style="display:inline-block;border:1px solid #1f2a24;color:#f7f9f4;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px">Open the job list</a></p>
    ${similarSection(similar)}
  `)
}

function goneBodyHtml(similar: Job[]): string {
  return pageShell(`
    <p style="margin:0 0 10px;color:#c6ff3f;font-size:12px;letter-spacing:0.14em;text-transform:uppercase;font-weight:600">Job closed</p>
    <h1 style="margin:0 0 14px;font-size:32px;line-height:1.15;letter-spacing:-0.02em">This job is no longer available</h1>
    <p style="margin:0 0 22px;font-size:16px;line-height:1.6;color:#c8cec3">This job has closed or was removed by the employer. Look at the similar jobs below, search open roles, or open the job list.</p>
    ${searchFormHtml()}
    <p style="margin:0 0 30px"><a href="/" style="display:inline-block;background:#c6ff3f;color:#050505;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px;margin:0 10px 10px 0">Go to the job list</a><a href="/home" style="display:inline-block;border:1px solid #1f2a24;color:#f7f9f4;font-weight:600;text-decoration:none;padding:12px 20px;border-radius:999px">Open the job map</a></p>
    ${similarSection(similar)}
  `)
}

async function similarTo(env: Env, job: Job | null): Promise<Job[]> {
  try {
    const rows = await latestJobs(env, 7, job?.role ?? null)
    return rows.filter((entry) => entry.id !== job?.id).slice(0, 6)
  } catch {
    return []
  }
}

/** Answer /job/<id>, or null when the path is not a job page. */
export async function handleJobPage(request: Request, env: Env): Promise<Response | null> {
  const url = new URL(request.url)
  const id = jobIdFromPath(url.pathname)
  if (!id) return null

  let lookup
  try {
    lookup = await findJobById(env, id)
  } catch (error) {
    console.error('[jobora-job] lookup failed', error instanceof Error ? error.message : 'unknown error')
    return await notFoundPage(request, env)
  }

  if (lookup.status === 'missing') return await notFoundPage(request, env)

  const template = await readShell(request, env)
  if (!template) return await notFoundPage(request, env)

  if (lookup.status === 'expired') {
    const similar = await similarTo(env, null)
    const html = renderDocument(template, {
      path: normalisePath(url.pathname),
      metaTitle: 'This job is no longer available | Jobora',
      metaDescription:
        'This job has closed or was removed by the employer. See similar open jobs on Jobora.',
      index: false,
      body: goneBodyHtml(similar),
    })
    return new Response(request.method === 'HEAD' ? null : html, {
      status: 410,
      headers: { ...HTML_HEADERS, 'x-robots-tag': 'noindex, follow' },
    })
  }

  const job = lookup.job
  const similar = await similarTo(env, job)
  const place = placeOf(job)
  const metaTitle = `${job.title} at ${job.company}${place ? ` in ${place}` : ''} | Jobora`
  const baseDescription = `${job.title} at ${job.company}${place ? ` in ${place}` : ''}.${
    job.salary ? ` Salary ${job.salary}.` : ''
  } See the role on Jobora and apply.`
  const metaDescription =
    baseDescription.length > 155 ? `${baseDescription.slice(0, 152).trimEnd()}…` : baseDescription
  const canonical = `${SITE_ORIGIN}${jobPath(job.id)}`
  const html = renderDocument(template, {
    path: jobPath(job.id),
    metaTitle,
    metaDescription,
    index: true,
    jsonLd: {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          '@id': `${canonical}#page`,
          url: canonical,
          name: metaTitle,
          description: metaDescription,
          inLanguage: 'en',
          isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
        },
      ],
    },
    body: liveBodyHtml(job, similar),
  })
  return new Response(request.method === 'HEAD' ? null : html, {
    status: 200,
    headers: HTML_HEADERS,
  })
}
