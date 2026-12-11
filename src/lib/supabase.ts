import { createClient } from '@supabase/supabase-js'

/**
 * Browser Supabase client.
 *
 * Only the publishable (or legacy anon) key belongs here. It is public by
 * design: Row Level Security decides what it can read, and the service_role
 * key stays in the Cloudflare Worker. `VITE_SUPABASE_URL` and
 * `VITE_SUPABASE_PUBLISHABLE_KEY` override the defaults when a build targets a
 * different project.
 */
const FALLBACK_URL = 'https://aemgiozizhxyqhqilwkb.supabase.co'
const FALLBACK_PUBLISHABLE_KEY = 'sb_publishable_GgEgooERP2xV_atDP9--uw_qyswjiRk'

export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || FALLBACK_URL).replace(/\/+$/, '')
export const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || FALLBACK_PUBLISHABLE_KEY

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    // Keep the visitor signed in across visits, refresh the token in the
    // background, and pick up the tokens Supabase puts in the URL after an
    // email link or a password reset.
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'jobora.auth',
  },
})
