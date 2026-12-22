/// <reference types="@cloudflare/workers-types" />
import type { Env } from './supabase'
import { handleJobs } from './jobsApi'
import { describeClientFailure, inspectConfig, rpc } from './supabase'
import { runFreehireCloseSync, runFreehireSync } from './freehire'
import { readJobDataStatus, runJobDataSync } from './jobdata'
import { handleBlogPost } from './blogPage'
import { handleCityPage } from './cityPage'
import { handleFilterPage } from './filterPage'
import { handlePage, robotsTxt, sitemapXml } from './pages'
import { loadFeaturedJobs } from './employers'
import { runSync } from './sync'

export { Env }

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/api/health' || url.pathname === '/health') {
      // Report which configuration value is missing or wrong, so a failure can be
      // diagnosed from the response alone. The check describes values; it never
      // returns them, and it makes no network call.
      const configuration = inspectConfig(env)
      const noStore = { 'cache-control': 'no-store' }

      if (!configuration.ok) {
        console.error(
          '[jobora-health] configuration problem',
          configuration.problems.map((p) => `${p.variable}: ${p.issue}`).join('; '),
        )
        return Response.json(
          { ok: false, error: 'database unavailable', cause: 'configuration', configuration },
          { status: 500, headers: noStore },
        )
      }

      try {
        const health = await rpc<{ ok?: boolean; jobs?: number }>(env, 'jobora_api_health')
        return Response.json(
          { ok: true, jobs: Number(health?.jobs ?? 0), configuration },
          { headers: noStore },
        )
      } catch (error) {
        const reason = describeClientFailure(error)
        console.error('[jobora-health] database check failed', reason)
        return Response.json(
          { ok: false, error: 'database unavailable', cause: 'supabase', reason, configuration },
          { status: 500, headers: noStore },
        )
      }
    }

    if (url.pathname === '/api/jobs' || url.pathname === '/jobs') {
      // The database changes at most every few hours (the sync runs on a cron),
      // so a short edge cache turns a repeat pan into an instant answer. The
      // key is the whole query string, so a different box or filter is its own
      // entry. Only GET is cacheable; anything else falls through.
      // `default` is the Workers cache namespace; the installed type package
      // does not declare it, so it is read through a narrow cast.
      const edgeCache = (caches as unknown as { default: Cache }).default
      const cacheable = request.method === 'GET' && Boolean(edgeCache)
      const cacheKey = new Request(url.toString(), { method: 'GET' })
      if (cacheable) {
        const hit = await edgeCache.match(cacheKey).catch(() => undefined)
        if (hit) return hit
      }

      let result
      try {
        result = await handleJobs(request, env)
      } catch (error) {
        console.error('[jobora-jobs] query failed', error instanceof Error ? error.message : 'unknown error')
        return Response.json({ error: 'database unavailable' }, { status: 500 })
      }

      const headers: Record<string, string> = {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': result.status === 200 && cacheable
          ? 'public, max-age=60, s-maxage=300, stale-while-revalidate=600'
          : 'no-store',
      }
      const response = new Response(JSON.stringify(result.body), { status: result.status, headers })
      if (result.status === 200 && cacheable) {
        ctx.waitUntil(edgeCache.put(cacheKey, response.clone()).catch(() => undefined))
      }
      return response
    }

    if (url.pathname === '/api/featured') {
      // Roles from the public job boards of well-known employers. The boards
      // change slowly, so the answer is kept at the edge for half an hour.
      const edgeCache = (caches as unknown as { default: Cache }).default
      const cacheable = request.method === 'GET' && Boolean(edgeCache)
      const cacheKey = new Request(url.toString(), { method: 'GET' })
      if (cacheable) {
        const hit = await edgeCache.match(cacheKey).catch(() => undefined)
        if (hit) return hit
      }

      let status = 200
      let body: unknown
      try {
        const featured = await loadFeaturedJobs()
        body = { ...featured, updatedAt: new Date().toISOString() }
      } catch (error) {
        console.error(
          '[jobora-featured] board read failed',
          error instanceof Error ? error.message : 'unknown error',
        )
        status = 500
        body = { jobs: [], boards: 0 }
      }

      const response = new Response(JSON.stringify(body), {
        status,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control':
            status === 200
              ? 'public, max-age=600, s-maxage=1800, stale-while-revalidate=3600'
              : 'no-store',
        },
      })
      if (status === 200 && cacheable) {
        ctx.waitUntil(edgeCache.put(cacheKey, response.clone()).catch(() => undefined))
      }
      return response
    }

    if (url.pathname === '/api/sync') {
      if (request.method !== 'POST') {
        return new Response('Method not allowed', { status: 405 })
      }
      const secret = env.JOBORA_SYNC_SECRET
      if (!secret) {
        return Response.json(
          { error: 'manual sync is disabled: JOBORA_SYNC_SECRET is not configured' },
          { status: 503 },
        )
      }
      const auth = request.headers.get('authorization') ?? ''
      if (auth !== `Bearer ${secret}`) {
        return new Response('Unauthorized', { status: 401 })
      }
      const requested = Number(url.searchParams.get('records') ?? '')
      const maxRecords = Number.isFinite(requested) && requested > 0 ? Math.floor(requested) : undefined
      try {
        const report = await runSync(env, maxRecords)
        return Response.json(report)
      } catch (error) {
        console.error('[jobora-sync] manual sync failed', error instanceof Error ? error.message : 'unknown error')
        return Response.json({ error: 'sync failed' }, { status: 500 })
      }
    }

    if (url.pathname === '/api/jobdata-sync') {
      const secret = (env.JOBORA_JOB_DATA_SYNC_SECRET ?? '').trim()
      if (!secret) {
        return Response.json(
          { error: 'jobdata sync is disabled: JOBORA_JOB_DATA_SYNC_SECRET is not configured' },
          { status: 503 },
        )
      }
      const auth = request.headers.get('authorization') ?? ''
      if (auth !== `Bearer ${secret}`) return new Response('Unauthorized', { status: 401 })

      if (request.method === 'GET') {
        try {
          return Response.json(await readJobDataStatus(env), { headers: { 'cache-control': 'no-store' } })
        } catch (error) {
          console.error('[jobora-jobdata] status failed', error instanceof Error ? error.message : 'unknown error')
          return Response.json({ error: 'status failed' }, { status: 500 })
        }
      }

      if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 })
      const modeParam = url.searchParams.get('mode')
      const mode = modeParam === 'backfill' ? 'backfill' : 'daily'
      const numberParam = (name: string): number | undefined => {
        const value = Number(url.searchParams.get(name) ?? '')
        return Number.isFinite(value) && value > 0 ? Math.floor(value) : undefined
      }
      try {
        const report = await runJobDataSync(env, {
          mode,
          budget: numberParam('budget'),
          maxPages: numberParam('pages'),
          pageSize: numberParam('pageSize'),
        })
        return Response.json(report, { headers: { 'cache-control': 'no-store' } })
      } catch (error) {
        console.error('[jobora-jobdata] manual sync failed', error instanceof Error ? error.message : 'unknown error')
        return Response.json(
          { error: 'jobdata sync failed', reason: error instanceof Error ? error.message : 'unknown error' },
          { status: 500 },
        )
      }
    }

    // No known API route matched. Answer as JSON so a typo or a trailing slash
    // under /api/ can never fall through to the SPA fallback and hand the
    // frontend index.html with a 200 status.
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return Response.json({ error: 'not found' }, { status: 404 })
    }

    // Built files keep their own long-lived cache: send them straight on.
    if (
      url.pathname.startsWith('/assets/') ||
      url.pathname === '/og.png' ||
      url.pathname === '/logo.svg'
    ) {
      return env.ASSETS.fetch(request)
    }

    if (url.pathname === '/robots.txt') {
      return new Response(robotsTxt(), {
        headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' },
      })
    }

    if (url.pathname === '/sitemap.xml') {
      return new Response(await sitemapXml(env), {
        headers: {
          'content-type': 'application/xml; charset=utf-8',
          'cache-control': 'public, max-age=3600',
        },
      })
    }

    // One page per job category, work type and country
    // (/jobs/category/engineering), one page per city (/jobs/london) and one
    // page per blog post (/blog/<id>). They read the job list and the post from
    // the database, so they are built before the fixed pages.
    const filterPage = await handleFilterPage(request, env)
    if (filterPage) return filterPage

    const city = await handleCityPage(request, env)
    if (city) return city

    const post = await handleBlogPost(request, env)
    if (post) return post

    // A page. Each public address answers with its own title, description,
    // canonical link and page text, so search engines index it on its own.
    const page = await handlePage(request, env)
    if (page) return page

    // Anything else is a static asset.
    return env.ASSETS.fetch(request)
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    // A cron run still obeys the weekly 20,000-record policy; when the week's
    // budget is spent the run stops at once and records why.
    ctx.waitUntil(
      runSync(env).then((report) => {
        console.log('[jobora-sync]', JSON.stringify(report))
      }).catch((error) => {
        console.error('[jobora-sync] failed', error instanceof Error ? error.message : 'unknown error')
      }),
    )

    // The second feed. It stores at most 100 jobs per UTC day (the first load is
    // the separate 10,000 backfill), and never a job Headcount Labs already has.
    ctx.waitUntil(
      runFreehireSync(env).then((report) => {
        console.log('[jobora-freehire]', JSON.stringify(report))
      }).catch((error) => {
        console.error('[jobora-freehire] failed', error instanceof Error ? error.message : 'unknown error')
      }),
    )

    // Delist the freehire postings that closed since the last run, so the map
    // never shows a job that is gone.
    ctx.waitUntil(
      runFreehireCloseSync(env).then((report) => {
        console.log('[jobora-freehire-close]', JSON.stringify(report))
      }).catch((error) => {
        console.error('[jobora-freehire-close] failed', error instanceof Error ? error.message : 'unknown error')
      }),
    )

    // The third feed: newest salary-bearing roles first, then remote roles,
    // capped at the day's top-up once the 100,000 backfill has finished.
    ctx.waitUntil(
      runJobDataSync(env, { mode: 'daily', maxPages: 1 }).then((report) => {
        console.log('[jobora-jobdata]', JSON.stringify(report))
      }).catch((error) => {
        console.error('[jobora-jobdata] failed', error instanceof Error ? error.message : 'unknown error')
      }),
    )
  },
}
