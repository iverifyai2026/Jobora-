/// <reference types="@cloudflare/workers-types" />
import type { Client } from 'pg'

export type Env = {
  HEADCOUNTLABS_API_KEY: string
  SUPABASE_DB_URL: string
  JOBORA_SYNC_SECRET?: string
  ASSETS: Fetcher
}

export async function withClient<T>(env: Env, fn: (client: Client) => Promise<T>): Promise<T> {
  const { Client } = await import('pg')
  const client = new Client({ connectionString: env.SUPABASE_DB_URL })
  await client.connect()
  try {
    return await fn(client)
  } finally {
    await client.end().catch(() => {})
  }
}