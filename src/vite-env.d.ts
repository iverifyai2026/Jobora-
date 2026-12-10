/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the Jobora jobs API. When unset, demonstration data is used. */
  readonly VITE_JOBORA_API_URL?: string
  /** Supabase project URL for the browser client (public). */
  readonly VITE_SUPABASE_URL?: string
  /** Supabase publishable (or legacy anon) key (public by design). */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
