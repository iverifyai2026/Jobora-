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
  /** Second job feed, used for remote and startup roles. */
  FREEHIRE_API_KEY?: string
  /** Third job feed: jobdataapi.com API key. */
  JOB_DATA?: string
  JOBORA_SYNC_SECRET?: string
  /** Bearer token for POST/GET /api/jobdata-sync. */
  JOBORA_JOB_DATA_SYNC_SECRET?: string
  JOBORA_SYNC_MAX_RECORDS?: string
  /** Optional override for the weekly record policy (default 20,000). */
  JOBORA_SYNC_WEEKLY_RECORDS?: string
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

export type ConfigCheck = {
  /** True when every value passes the same checks `rpc()` applies. */
  ok: boolean
  /** One entry per problem, naming the variable and the fault. Never a value. */
  problems: { variable: string; issue: string }[]
  /** A short, non-secret description of each value. Never the value itself. */
  values: Record<string, string>
}

/**
 * Read the `role` and `ref` claims out of a JWT-style key so the check can say
 * "this is the anon key" or "the key and the URL are from different projects".
 * The claims are already in the key; nothing here is logged or returned.
 */
function jwtClaims(key: string): { role?: string; ref?: string } | undefined {
  const parts = key.split('.')
  if (parts.length !== 3) return undefined
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const json = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '='))) as Record<string, unknown>
    return {
      role: typeof json.role === 'string' ? json.role : undefined,
      ref: typeof json.ref === 'string' ? json.ref : undefined,
    }
  } catch {
    return undefined
  }
}

/**
 * Describe the Supabase configuration without revealing it.
 *
 * The response of `/api/health` is public, so this function reports only what
 * kind of value is present and how it fails a check. It never returns a key, a
 * key fragment, or the full URL: the URL is reduced to "uses https" and "is a
 * *.supabase.co host", and the key to its public prefix type and JWT role.
 */
export function inspectConfig(env: Env): ConfigCheck {
  const problems: { variable: string; issue: string }[] = []
  const values: Record<string, string> = {}

  // --- SUPABASE_URL -------------------------------------------------------
  let hostProject: string | undefined
  const rawUrl = env.SUPABASE_URL ?? ''
  if (!rawUrl.trim()) {
    problems.push({ variable: 'SUPABASE_URL', issue: 'not set' })
    values.SUPABASE_URL = 'not set'
  } else {
    const cleaned = rawUrl.trim().replace(/\/+$/, '')
    let parsed: URL | undefined
    try {
      parsed = new URL(cleaned)
    } catch {
      parsed = undefined
    }
    if (!parsed) {
      problems.push({ variable: 'SUPABASE_URL', issue: 'not a valid URL' })
      values.SUPABASE_URL = 'set, but not a valid URL (check for quotes or extra text)'
    } else {
      const loopback =
        parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]'
      if (parsed.protocol !== 'https:' && !(loopback && parsed.protocol === 'http:')) {
        problems.push({ variable: 'SUPABASE_URL', issue: `must use https, found ${parsed.protocol}` })
        values.SUPABASE_URL = `set, but the scheme is ${parsed.protocol}`
      } else {
        const isSupabaseHost = parsed.hostname.endsWith('.supabase.co')
        if (!isSupabaseHost && !loopback) {
          problems.push({ variable: 'SUPABASE_URL', issue: 'host is not a *.supabase.co project URL' })
          values.SUPABASE_URL = 'set, https, but the host is not *.supabase.co'
        } else {
          values.SUPABASE_URL = 'set, https, *.supabase.co host'
        }
        hostProject = parsed.hostname.split('.')[0]
      }
    }
  }

  // --- SUPABASE_SERVICE_ROLE_KEY -----------------------------------------
  const rawKey = env.SUPABASE_SERVICE_ROLE_KEY ?? ''
  const key = rawKey.trim()
  if (!key) {
    problems.push({ variable: 'SUPABASE_SERVICE_ROLE_KEY', issue: 'not set' })
    values.SUPABASE_SERVICE_ROLE_KEY = 'not set'
  } else {
    const trimmedNote = rawKey !== rawKey.trim() ? ', had surrounding whitespace (ignored)' : ''
    if (key.startsWith('eyJ')) {
      const claims = jwtClaims(key)
      if (!claims) {
        problems.push({ variable: 'SUPABASE_SERVICE_ROLE_KEY', issue: 'looks like a JWT but cannot be decoded' })
        values.SUPABASE_SERVICE_ROLE_KEY = `set, JWT-style, not decodable${trimmedNote}`
      } else if (claims.role !== 'service_role') {
        problems.push({
          variable: 'SUPABASE_SERVICE_ROLE_KEY',
          issue: `is a JWT with role "${claims.role ?? 'unknown'}"; this endpoint requires service_role`,
        })
        values.SUPABASE_SERVICE_ROLE_KEY = `set, JWT-style, role ${claims.role ?? 'unknown'}${trimmedNote}`
      } else {
        values.SUPABASE_SERVICE_ROLE_KEY = `set, JWT-style, role service_role${trimmedNote}`
      }

      // A key from another project fails with 401. Detect it without printing either side.
      if (claims?.ref && hostProject && claims.ref !== hostProject) {
        problems.push({
          variable: 'SUPABASE_SERVICE_ROLE_KEY',
          issue: 'belongs to a different Supabase project than SUPABASE_URL',
        })
      }
    } else if (key.startsWith('sb_secret_')) {
      values.SUPABASE_SERVICE_ROLE_KEY = `set, sb_secret_ key${trimmedNote}`
    } else if (key.startsWith('sb_publishable_')) {
      problems.push({
        variable: 'SUPABASE_SERVICE_ROLE_KEY',
        issue: 'is a publishable key; this endpoint requires the secret key',
      })
      values.SUPABASE_SERVICE_ROLE_KEY = `set, sb_publishable_ key${trimmedNote}`
    } else {
      problems.push({ variable: 'SUPABASE_SERVICE_ROLE_KEY', issue: 'unrecognised key format' })
      values.SUPABASE_SERVICE_ROLE_KEY = `set, unrecognised format (neither a JWT nor sb_secret_)${trimmedNote}`
    }
  }

  return { ok: problems.length === 0, problems, values }
}

/**
 * Turn an upstream failure into a safe reason. Only the HTTP status is read: the
 * PostgREST body can echo request details, so it is never returned or logged.
 */
export function describeClientFailure(error: unknown): string {
  if (error instanceof SupabaseError) {
    if (error.status === 401 || error.status === 403) {
      return `Supabase rejected the key (HTTP ${error.status}). The key is set but not accepted.`
    }
    if (error.status === 404) return 'RPC function not found (HTTP 404). Run supabase/rpc.sql.'
    if (error.status === 429) return 'Supabase rate limited the call (HTTP 429).'
    if (error.status >= 500) return `Supabase did not answer (HTTP ${error.status}).`
    return `The database call failed (HTTP ${error.status}).`
  }
  return 'The database call failed before Supabase answered (network or DNS).'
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
