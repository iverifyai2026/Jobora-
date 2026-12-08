/// <reference types="@cloudflare/workers-types" />

/**
 * Supabase access for the Worker: HTTPS PostgREST RPC only.
 *
 * There is no PostgreSQL connection here — no Hyperdrive binding, no TCP, no
 * connection string, no TLS escape hatch. Every database operation is one
 * `POST {SUPABASE_URL}/rest/v1/rpc/<name>` call with a server-side key, and the
 * SQL itself lives in `supabase/rpc.sql` as `security definer` functions that
 * only `service_role` may execute.
 *
 * The key never leaves the Worker: it is read from the environment, sent only
 * to the project's own origin, and never logged or returned in a response.
 */

export type Env = {
  /** Project URL, e.g. https://abcdefghijklmnopqrst.supabase.co (Cloudflare secret). */
  SUPABASE_URL: string
  /** service_role key or a newer `sb_secret_…` key (Cloudflare secret). */
  SUPABASE_SERVICE_ROLE_KEY: string
  HEADCOUNTLABS_API_KEY: string
  JOBORA_SYNC_SECRET?: string
  JOBORA_SYNC_MAX_RECORDS?: string
  ASSETS: Fetcher
}

const DEFAULT_TIMEOUT_MS = 20_000

/** A failed Supabase call. `status` is the upstream HTTP status (503 for transport failures). */
export class SupabaseError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'SupabaseError'
    this.status = status
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Build the RPC URL and refuse anything that is not HTTPS. The only exception is
 * a loopback host, which is how the API is exercised locally; nothing else may
 * downgrade the transport.
 */
function rpcUrl(env: Env, fn: string): string {
  const raw = (env.SUPABASE_URL ?? '').trim().replace(/\/+$/, '')
  if (!raw) throw new SupabaseError('SUPABASE_URL is not configured', 503)

  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    throw new SupabaseError('SUPABASE_URL is not a valid URL', 503)
  }

  const loopback = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]'
  if (parsed.protocol !== 'https:' && !(loopback && parsed.protocol === 'http:')) {
    throw new SupabaseError('SUPABASE_URL must use https', 503)
  }

  return `${raw}/rest/v1/rpc/${encodeURIComponent(fn)}`
}

export type RpcOptions = {
  timeoutMs?: number
  /** Retries after the first attempt. Reads may retry; writes must not. */
  retries?: number
}

/**
 * Call one PostgREST RPC function.
 *
 * Reads retry once on a network error, timeout, 429 or 5xx. Writes pass
 * `retries: 0` on purpose: a timeout can mean the transaction committed, so
 * replaying a write could charge Headcount quota twice or apply a page twice.
 */
export async function rpc<T>(
  env: Env,
  fn: string,
  args: Record<string, unknown> = {},
  options: RpcOptions = {},
): Promise<T> {
  const key = (env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()
  if (!key) throw new SupabaseError('SUPABASE_SERVICE_ROLE_KEY is not configured', 503)

  const url = rpcUrl(env, fn)
  const body = JSON.stringify(args)
  const retries = Math.max(0, Math.floor(options.retries ?? 1))
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (attempt > 0) await sleep(400 * attempt)

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    let outcome: { ok: true; value: T } | { ok: false; retryable: boolean; error: SupabaseError }

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          apikey: key,
          authorization: `Bearer ${key}`,
          'x-client-info': 'jobora-worker',
        },
        body,
        signal: controller.signal,
      })

      if (response.ok) {
        outcome = { ok: true, value: (await response.json()) as T }
      } else {
        // Keep the message short and free of credentials: status plus a bounded
        // slice of the PostgREST error body (a SQLSTATE, never a key).
        const detail = (await response.text().catch(() => '')).slice(0, 300)
        outcome = {
          ok: false,
          retryable: response.status === 429 || response.status >= 500,
          error: new SupabaseError(
            `Supabase rpc ${fn} failed: ${response.status}${detail ? ` ${detail}` : ''}`,
            response.status,
          ),
        }
      }
    } catch {
      const aborted = controller.signal.aborted
      outcome = {
        ok: false,
        retryable: true,
        error: new SupabaseError(`Supabase rpc ${fn} ${aborted ? 'timed out' : 'request failed'}`, 503),
      }
    } finally {
      clearTimeout(timer)
    }

    if (outcome.ok) return outcome.value
    if (!outcome.retryable || attempt === retries) throw outcome.error
  }

  throw new SupabaseError(`Supabase rpc ${fn} failed`, 503)
}
