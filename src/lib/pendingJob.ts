import type { Job } from '../data/jobs'

const STORAGE_KEY = 'jobora.pending-job'
/** A saved job stops steering sign-in after a week. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

export type PendingJob = { job: Job; savedAt: number }

/**
 * The job a visitor clicked before signing up. It is kept in localStorage, so
 * it survives the trip through sign-up, email confirmation or Google sign-in
 * (including a full page reload) and can be unlocked again without searching.
 */
export function savePendingJob(job: Job): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ job, savedAt: Date.now() }))
  } catch {
    // Private mode or a full quota: the job is still open in this tab's state.
  }
}

export function readPendingJob(): PendingJob | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as PendingJob
    if (!parsed?.job?.id || !parsed.job.title) return null
    if (typeof parsed.savedAt === 'number' && Date.now() - parsed.savedAt > MAX_AGE_MS) return null
    return parsed
  } catch {
    return null
  }
}

export function clearPendingJob(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing to do.
  }
}
