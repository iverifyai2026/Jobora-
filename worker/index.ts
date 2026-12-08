/// <reference types="@cloudflare/workers-types" />
import type { Env } from './db'
import { handleJobs } from './jobsApi'
import { runSync } from './sync'

export { Env }

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/api/health' || url.pathname === '/health') {
      try {
        const { withClient } = await import('./db')
        const { rows } = await withClient(env, async (client) => client.query('SELECT COUNT(*)::int AS c FROM jobora.jobs'))
        return Response.json({ ok: true, jobs: rows[0]?.c ?? 0 })
      } catch (error) {
        console.error('[jobora-health] database check failed', error)
        return Response.json({ ok: false, error: 'database unavailable' }, { status: 500 })
      }
    }

    if (url.pathname === '/api/jobs' || url.pathname === '/jobs') {
      const result = await handleJobs(request, env)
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
        console.error('[jobora-sync] manual sync failed', error)
        return Response.json({ error: 'sync failed' }, { status: 500 })
      }
    }

    // Everything else is a static asset (SPA fallback handled by assets config).
    return env.ASSETS.fetch(request)
  },

  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      runSync(env).then((report) => {
        console.log('[jobora-sync]', JSON.stringify(report))
      }).catch((error) => {
        console.error('[jobora-sync] failed', error)
      }),
    )
  },
}