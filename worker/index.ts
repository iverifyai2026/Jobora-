/// <reference types="@cloudflare/workers-types" />
import type { Env } from './supabase'
import { handleJobs } from './jobsApi'
import { describeClientFailure, inspectConfig, rpc } from './supabase'
import { runSync } from './sync'

export { Env }

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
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
      let result
      try {
        result = await handleJobs(request, env)
      } catch (error) {
        console.error('[jobora-jobs] query failed', error instanceof Error ? error.message : 'unknown error')
        return Response.json({ error: 'database unavailable' }, { status: 500 })
      }
      return new Response(JSON.stringify(result.body), {
        status: result.status,
        headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
      })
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

    // No known API route matched. Answer as JSON so a typo or a trailing slash
    // under /api/ can never fall through to the SPA fallback and hand the
    // frontend index.html with a 200 status.
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return Response.json({ error: 'not found' }, { status: 404 })
    }

    // Everything else is a static asset (SPA fallback handled by assets config).
    return env.ASSETS.fetch(request)
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      runSync(env).then((report) => {
        console.log('[jobora-sync]', JSON.stringify(report))
      }).catch((error) => {
        console.error('[jobora-sync] failed', error instanceof Error ? error.message : 'unknown error')
      }),
    )
  },
}
