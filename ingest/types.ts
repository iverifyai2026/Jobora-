/**
 * Types for the Headcount Labs Jobs API (https://api.headcountlabs.com).
 *
 * Only the fields this project reads are modelled. Every text-like value is a
 * "field state": read `state` first, then `value` if there is one.
 */

export type FieldState<T> =
  | { state: 'known' | 'derived'; value: T; evidence?: string[] }
  | { state: 'source_unmapped'; value: null; evidence?: string[] }
  | { state: 'source_omitted' | 'extraction_failed' }

/** The value of a field state, or null when the source gave nothing usable. */
export function fieldValue<T>(field: FieldState<T> | null | undefined): T | null {
  if (!field) return null
  if (field.state === 'known' || field.state === 'derived') return field.value ?? null
  return null
}

export type JobLocation = {
  city?: string | null
  region?: string | null
  country?: string | null
  county_fips?: string | null
  postal_code?: string | null
  street?: string | null
  zip?: string | null
}

export type PostingLocation = {
  city?: string | null
  state?: string | null
  country?: string | null
  remote?: boolean | null
  latitude?: number | null
  longitude?: number | null
  postalCode?: string | null
}

export type PostingPay = {
  min?: number | null
  max?: number | null
  currency?: string | null
  interval?: string | null
}

export type HeadcountPosting = {
  posting_id: string
  source?: string
  source_posting_id?: string | null
  posting_status?: 'listed' | 'no_longer_listed' | string
  posting_url?: FieldState<string>
  application_url?: FieldState<string>
  location?: FieldState<PostingLocation>
  pay?: FieldState<PostingPay>
  source_posted_at?: string | null
  first_seen_at?: string | null
  source_data?: {
    employment_type?: string | null
    job_location_type?: string | null
    source_posted_at?: string | null
  } | null
}

export type HeadcountJob = {
  job_id: string
  currentness?: 'current' | 'uncertain' | 'not_current'
  stale?: boolean
  company_id?: string | null
  employer_name?: FieldState<string>
  title?: FieldState<string>
  work_arrangement?: FieldState<string>
  locations?: FieldState<JobLocation>[]
  job_first_seen_at?: string
  curated_at?: string
  job_updated_at?: string
  postings?: HeadcountPosting[]
}

export type JobListResponse = {
  data: HeadcountJob[]
  next_cursor: string | null
  snapshot_watermark: string
  total?: number | null
}

export type JobChangeType = 'created' | 'updated' | 'expired'

export type JobChange = {
  event_id: string
  job_id: string
  type: JobChangeType
  occurred_at: string
  /** Present on created and updated events only. */
  job?: HeadcountJob
}

export type JobsChangesResponse = {
  data: JobChange[]
  resume_cursor: string
  has_more: boolean
  snapshot_watermark: string
}

export type ErrorEnvelope = {
  error?: {
    code?: string
    message?: string
    request_id?: string
    alias?: string
    limit_scope?: string
  }
}
