/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the Jobora jobs API. When unset, demonstration data is used. */
  readonly VITE_JOBORA_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
