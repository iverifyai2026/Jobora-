import type { ErrorEnvelope, JobListResponse, JobsChangesResponse } from './types.ts'

/**
 * Thin client for the Headcount Labs Jobs API.
 *
 * It exists to make the expensive part impossible to get wrong: every response
 * is read for its record accounting, the caller is told when the monthly
 * allowance is spent, and the request rate is kept under one per second.
 */

export type UsageSnapshot = {
  /** Whether the record headers describe the UTC day or the UTC month. */
  scope: 'month' | 'day' | 'unknown'
  used: number | null
  limit: number | null
  remaining: number | null
  resetAt: string | null
}

export class HeadcountApiError extends Error {
  readonly status: number
  readonly code: string
  readonly requestId: string | null

  constructor(message: string, status: number, code: string, requestId: string | null = null) {
    super(message)
    this.name = 'HeadcountApiError'
    this.status = status
    this.code = code
    this.requestId = requestId
  }
}

/** The stored cursor belongs to an older catalog snapshot. Start that pass again. */
export class StaleCursorError extends HeadcountApiError {
  constructor(message: string) {
    super(message, 400, 'invalid_cursor')
    this.name = 'StaleCursorError'
  }
}

/** The monthly record allowance (or the account's spend cap) is exhausted. */
export class QuotaExceededError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'QuotaExceededError'
  }
}

export type ClientOptions = {
  apiKey: string
  baseUrl?: string
  fetchImpl?: typeof fetch
  minRequestIntervalMs?: number
  maxRetries?: number
  log?: (message: string) => void
  sleep?: (ms: number) => Promise<void>
}

const QUOTA_SCOPES = new Set(['month', 'free_records', 'spend_cap', 'overage'])

function headerNumber(response: Response, name: string): number | null {
  const raw = response.headers.get(name)
  if (raw === null) return null
  const value = Number(raw)
  return Number.isFinite(value) ? value : null
}

export class HeadcountClient {
  private readonly apiKey: string
  private readonly baseUrl: string
  private readonly fetchImpl: typeof fetch
  private readonly minRequestIntervalMs: number
  private readonly maxRetries: number
  private readonly log: (message: string) => void
  private readonly sleep: (ms: number) => Promise<void>
  private lastRequestAt = 0
  private usage: UsageSnapshot = { scope: 'unknown', used: null, limit: null, remaining: null, resetAt: null }

  constructor(options: ClientOptions) {
    this.apiKey = options.apiKey
    this.baseUrl = (options.baseUrl ?? 'https://api.headcountlabs.com').replace(/\/+$/, '')
    this.fetchImpl = options.fetchImpl ?? fetch
    this.minRequestIntervalMs = options.minRequestIntervalMs ?? 1_100
    this.maxRetries = options.maxRetries ?? 4
    this.log = options.log ?? (() => {})
    this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  }

  usageSnapshot(): UsageSnapshot {
    return { ...this.usage }
  }

  /**
   * Records left in the current UTC month, or null when the response headers
   * only described the day (the local ledger is authoritative then).
   */
  monthlyRecordsRemaining(): number | null {
    return this.usage.scope === 'month' ? this.usage.remaining : null
  }

  async listJobs(params: {
    cursor?: string | null
    limit?: number
    fields?: string
    currentness?: string
    sort?: 'updated'
  }): Promise<JobListResponse> {
    const query: Record<string, string | number | undefined> = {
      currentness: params.currentness ?? 'current',
      sort: params.sort ?? 'updated',
      limit: params.limit,
      fields: params.fields,
      include: 'source_data',
      cursor: params.cursor ?? undefined,
    }
    return this.request<JobListResponse>('/v1/jobs', query)
  }

  async listChanges(params: {
    after?: string | null
    since?: string
    types?: string
    limit?: number
  }): Promise<JobsChangesResponse> {
    const query: Record<string, string | number | undefined> = {
      types: params.types ?? 'created,expired',
      limit: params.limit,
      after: params.after ?? undefined,
      since: params.after ? undefined : params.since,
    }
    return this.request<JobsChangesResponse>('/v1/jobs/changes', query)
  }

  private captureUsage(response: Response): void {
    const window = (response.headers.get('X-Data-Records-Window') ?? '').toLowerCase()
    const scope: UsageSnapshot['scope'] = window === 'month' ? 'month' : window === 'day' ? 'day' : 'unknown'
    this.usage = {
      scope,
      used: headerNumber(response, 'X-Data-Records-Used'),
      limit: headerNumber(response, 'X-Data-Records-Limit'),
      remaining: headerNumber(response, 'X-Data-Records-Remaining'),
      resetAt: response.headers.get('X-Data-Records-Reset'),
    }
  }

  private url(path: string, query: Record<string, string | number | undefined>): URL {
    const url = new URL(`${this.baseUrl}${path}`)
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue
      url.searchParams.set(key, String(value))
    }
    return url
  }

  private async throttle(): Promise<void> {
    const elapsed = Date.now() - this.lastRequestAt
    const wait = this.minRequestIntervalMs - elapsed
    if (wait > 0) await this.sleep(wait)
    this.lastRequestAt = Date.now()
  }

  private async request<T>(path: string, query: Record<string, string | number | undefined>): Promise<T> {
    const url = this.url(path, query)
    let lastError: unknown = null

    for (let attempt = 0; attempt <= this.maxRetries; attempt += 1) {
      await this.throttle()

      let response: Response
      try {
        response = await this.fetchImpl(url, {
          headers: {
            authorization: `Bearer ${this.apiKey}`,
            accept: 'application/json',
          },
        })
      } catch (error) {
        lastError = error
        if (attempt === this.maxRetries) break
        await this.sleep(1_000 * (attempt + 1))
        continue
      }

      this.captureUsage(response)

      if (response.ok) return (await response.json()) as T

      const body = (await response.json().catch(() => ({}))) as ErrorEnvelope
      const code = body.error?.code ?? `http_${response.status}`
      const requestId = body.error?.request_id ?? null
      const scope = body.error?.limit_scope ?? ''

      if (response.status === 401) {
        throw new HeadcountApiError(
          'The Headcount Labs API key was rejected (401). Check the HEADCOUNTLABS_API_KEY secret.',
          401,
          code,
          requestId,
        )
      }

      if (response.status === 400 && code.includes('cursor')) {
        throw new StaleCursorError(body.error?.message ?? 'Cursor from an older catalog snapshot')
      }

      if (response.status === 429) {
        if (QUOTA_SCOPES.has(scope)) {
          throw new QuotaExceededError(
            `Headcount Labs allowance exhausted (${scope}). ${body.error?.message ?? ''}`.trim(),
          )
        }
        const retryAfter = Number(response.headers.get('Retry-After') ?? '0')
        if (attempt === this.maxRetries) {
          lastError = new HeadcountApiError('Rate limited (429)', 429, code, requestId)
          break
        }
        const waitSeconds = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 2 * (attempt + 1)
        this.log(`rate limited; waiting ${waitSeconds}s`)
        await this.sleep(waitSeconds * 1_000)
        continue
      }

      if (response.status === 503 || response.status === 504) {
        lastError = new HeadcountApiError(body.error?.message ?? 'Service unavailable', response.status, code, requestId)
        if (attempt === this.maxRetries) break
        await this.sleep(1_000 * (attempt + 1))
        continue
      }

      throw new HeadcountApiError(
        `${body.error?.message ?? `Request failed`} (${response.status} ${code})`,
        response.status,
        code,
        requestId,
      )
    }

    if (lastError instanceof Error) throw lastError
    throw new HeadcountApiError('Headcount Labs request failed', 0, 'network_error')
  }
}
