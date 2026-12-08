/// <reference types="@cloudflare/workers-types" />
import type { Client, ClientConfig } from 'pg'

type HyperdriveBinding = { connectionString: string }

export type Env = {
  HEADCOUNTLABS_API_KEY: string
  SUPABASE_DB_URL: string
  JOBORA_SYNC_SECRET?: string
  JOBORA_SYNC_MAX_RECORDS?: string
  /**
   * Local-only escape hatch for `wrangler dev`. Workers' TLS stack cannot trust
   * Supabase's private pooler CA, so a direct Supabase connection from a Worker
   * is either unencrypted or fails verification. Never set this in production.
   */
  JOBORA_ALLOW_INSECURE_DB?: string
  HYPERDRIVE?: HyperdriveBinding
  ASSETS: Fetcher
}

function clientConfig(connectionString: string, fromHyperdrive: boolean, allowInsecure: boolean): ClientConfig {
  let url = connectionString
  let host = ''
  try {
    const parsed = new URL(connectionString)
    parsed.searchParams.delete('sslmode')
    parsed.searchParams.delete('uselibpqcompat')
    host = parsed.hostname
    url = parsed.toString()
  } catch {
    // Leave an unparseable string alone; node-postgres will report it.
  }

  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(host)
  // Hyperdrive terminates TLS on Cloudflare's side; its local endpoint does not
  // need TLS from the Worker.
  const ssl = local || fromHyperdrive || allowInsecure ? false : true
  if (!local && !fromHyperdrive && !allowInsecure) {
    throw new Error(
      'Supabase pooler TLS cannot be verified by Workers: its certificate chain ' +
        'is signed by Supabase Root 2021 CA, which is not in the Workers trust ' +
        'store. Add a HYPERDRIVE binding, or set JOBORA_ALLOW_INSECURE_DB=true ' +
        'for local testing only.',
    )
  }

  return {
    connectionString: url,
    ssl,
    application_name: 'jobora-worker',
    connectionTimeoutMillis: 10_000,
    statement_timeout: 60_000,
    query_timeout: 60_000,
  }
}

/**
 * One short-lived connection per Worker request.
 *
 * Workers cannot keep a socket pool between invocations, so the connection is
 * always closed in `finally`. Timeouts keep a stalled pooler connection from
 * holding the invocation until the platform kills it.
 */
export async function withClient<T>(env: Env, fn: (client: Client) => Promise<T>): Promise<T> {
  const { Client } = await import('pg')
  const fromHyperdrive = Boolean(env.HYPERDRIVE?.connectionString)
  const connectionString = env.HYPERDRIVE?.connectionString ?? env.SUPABASE_DB_URL
  const config = clientConfig(connectionString, fromHyperdrive, env.JOBORA_ALLOW_INSECURE_DB === 'true')
  const client = new Client(config)
  await client.connect()
  try {
    return await fn(client)
  } finally {
    await client.end().catch(() => {})
  }
}
