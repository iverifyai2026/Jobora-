import type { HeadcountJob, HeadcountPosting, JobLocation, PostingLocation, PostingPay } from './types.ts'
import { fieldValue } from './types.ts'
import type { JobRow } from './store.ts'

/**
 * Turn an API job into a database row.
 *
 * Coordinates are only ever copied from a posting that published its own
 * latitude and longitude. If no posting has them, `lat`/`lng` stay null and the
 * job is "awaiting coordinates" — the map must never invent a position.
 */

function inRange(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180
}

function pickPrimaryPosting(postings: HeadcountPosting[]): HeadcountPosting | null {
  const listed = postings.filter((posting) => posting.posting_status === 'listed')
  const withApplication = listed.find((posting) => fieldValue(posting.application_url) !== null)
  return withApplication ?? listed[0] ?? postings[0] ?? null
}

function pickCoordinates(postings: HeadcountPosting[]): { lat: number; lng: number } | null {
  for (const posting of postings) {
    const location: PostingLocation | null = fieldValue(posting.location)
    const lat = location?.latitude
    const lng = location?.longitude
    if (typeof lat === 'number' && typeof lng === 'number' && inRange(lat, lng)) return { lat, lng }
  }
  return null
}

function firstLocation(job: HeadcountJob): JobLocation | null {
  for (const entry of job.locations ?? []) {
    const location = fieldValue(entry)
    if (location) return location
  }
  return null
}

function earliestPostedAt(postings: HeadcountPosting[]): string | null {
  let earliest: string | null = null
  for (const posting of postings) {
    const posted = posting.source_posted_at ?? posting.source_data?.source_posted_at ?? null
    if (!posted) continue
    if (earliest === null || posted < earliest) earliest = posted
  }
  return earliest
}

export function normalizeJob(job: HeadcountJob, fetchedAt: string): JobRow | null {
  if (!job || typeof job.job_id !== 'string' || !job.job_id) return null
  // Expired jobs are never stored; the listing filter already excludes them.
  if (job.currentness === 'not_current') return null

  const postings = Array.isArray(job.postings) ? job.postings : []
  const primary = pickPrimaryPosting(postings)
  const location = firstLocation(job)
  const coordinates = pickCoordinates(postings)
  const pay: PostingPay | null = primary ? fieldValue(primary.pay) : null

  return {
    jobId: job.job_id,
    title: fieldValue(job.title),
    employer: fieldValue(job.employer_name),
    city: location?.city ?? null,
    region: location?.region ?? null,
    country: location?.country ?? null,
    lat: coordinates?.lat ?? null,
    lng: coordinates?.lng ?? null,
    workArrangement: fieldValue(job.work_arrangement),
    employmentType: primary?.source_data?.employment_type ?? null,
    payMin: typeof pay?.min === 'number' ? pay.min : null,
    payMax: typeof pay?.max === 'number' ? pay.max : null,
    payCurrency: pay?.currency ?? null,
    payInterval: pay?.interval ?? null,
    applyUrl: primary ? (fieldValue(primary.application_url) ?? fieldValue(primary.posting_url)) : null,
    postingUrl: primary ? fieldValue(primary.posting_url) : null,
    currentness: job.currentness ?? 'current',
    stale: job.stale === true,
    postedAt: earliestPostedAt(postings),
    firstSeenAt: job.job_first_seen_at ?? null,
    updatedAt: job.job_updated_at ?? null,
    fetchedAt,
    payload: JSON.stringify(job),
  }
}
