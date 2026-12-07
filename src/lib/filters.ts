import type { Job } from '../data/jobs'

export type Filters = {
  q: string
  hiringNow: boolean
  role: string
  country: string
  workType: string
  employmentType: string
  yc: string
  accelerator: string
  industry: string
}

export const EMPTY_FILTERS: Filters = {
  q: '',
  hiringNow: false,
  role: '',
  country: '',
  workType: '',
  employmentType: '',
  yc: '',
  accelerator: '',
  industry: '',
}

export function isFiltering(f: Filters): boolean {
  return Boolean(
    f.q.trim() ||
      f.hiringNow ||
      f.role ||
      f.country ||
      f.workType ||
      f.employmentType ||
      f.yc ||
      f.accelerator ||
      f.industry,
  )
}

/** Filters shared by every repository implementation, so the map and the API agree. */
export function matchesJob(job: Job, f: Filters): boolean {
  if (f.hiringNow && !job.hiringNow) return false
  if (f.role && job.role !== f.role) return false
  if (f.workType && job.workArrangement !== f.workType) return false
  if (f.employmentType && job.employmentType !== f.employmentType) return false
  if (f.industry && job.industry !== f.industry) return false
  if (f.country && job.country !== f.country) return false

  if (f.yc && job.yc !== f.yc) return false
  if (f.accelerator && job.accelerator !== f.accelerator) return false

  const q = f.q.trim().toLowerCase()
  if (q) {
    const haystack = [job.title, job.company, job.role, job.industry, job.city, job.country]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
    if (!haystack.includes(q)) return false
  }
  return true
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value)
}

export function relativePosted(days: number | null): string {
  if (days === null) return 'Not published'
  if (days <= 1) return 'Today'
  if (days < 7) return `${days}d ago`
  if (days < 14) return '1w ago'
  return `${Math.round(days / 7)}w ago`
}
