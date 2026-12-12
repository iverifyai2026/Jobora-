import type { User } from '@supabase/supabase-js'
import type { EmploymentType, Job, Role, WorkArrangement } from '../data/jobs'
import { EMPLOYMENT_TYPE_OPTIONS, ROLE_OPTIONS, WORK_TYPE_OPTIONS } from '../data/jobs'
import { supabase } from './supabase'

/**
 * The short career summary a member fills in after signing up. It lives in the
 * account metadata, so it follows the member to any device without a new table.
 * A local copy makes the dashboard open instantly and survive a slow network.
 */
export type CareerProfile = {
  role: Role | ''
  headline: string
  skills: string
  years: string
  country: string
  workType: WorkArrangement | ''
  employmentType: EmploymentType | ''
  updatedAt: number
}

export type CareerSaveResult = { ok: true; profile: CareerProfile } | { ok: false; message: string }

export const YEARS_OPTIONS = ['0-1', '2-4', '5-9', '10+'] as const

export function emptyCareer(): CareerProfile {
  return {
    role: '',
    headline: '',
    skills: '',
    years: '',
    country: '',
    workType: '',
    employmentType: '',
    updatedAt: 0,
  }
}

/** How much of the summary is filled in, from 0 to 7 fields. */
export function careerProgress(profile: CareerProfile): number {
  const values = [
    profile.role,
    profile.headline.trim(),
    profile.skills.trim(),
    profile.years,
    profile.country,
    profile.workType,
    profile.employmentType,
  ]
  return values.filter(Boolean).length
}

export function careerSkillList(profile: CareerProfile): string[] {
  return profile.skills
    .split(',')
    .map((skill) => skill.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 12)
}

/**
 * Rank a role for this member: skills in the title come first, then open
 * hiring, a published salary and a recent posting.
 */
export function matchScore(job: Job, skills: string[], role: CareerProfile['role']): number {
  const title = job.title.toLowerCase()
  let score = 0
  for (const skill of skills) {
    if (skill && title.includes(skill)) score += 4
  }
  if (role && job.role === role) score += 1
  if (job.hiringNow) score += 2
  if (job.salary) score += 1
  if (job.postedDaysAgo !== null && job.postedDaysAgo <= 7) score += 1
  // A career match is a role, not a placement: internships come last.
  if (/\bintern/.test(title)) score -= 2
  return score
}

/** The map filters that follow from the career summary. */
export function careerFilters(profile: CareerProfile): Record<string, string> {
  const filters: Record<string, string> = {}
  if (profile.role) filters.role = profile.role
  if (profile.workType) filters.workType = profile.workType
  if (profile.employmentType) filters.employmentType = profile.employmentType
  if (profile.country) filters.country = profile.country
  return filters
}

export function careerMapPath(profile: CareerProfile): string {
  const params = new URLSearchParams(careerFilters(profile))
  const query = params.toString()
  return query ? `/?${query}` : '/'
}

function cacheKey(userId: string): string {
  return `jobora.career.${userId}`
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function normalise(value: unknown): CareerProfile | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const role = text(raw.role)
  const workType = text(raw.workType)
  const employmentType = text(raw.employmentType)
  return {
    role: (ROLE_OPTIONS as string[]).includes(role) ? (role as Role) : '',
    headline: text(raw.headline).slice(0, 120),
    skills: text(raw.skills).slice(0, 240),
    years: (YEARS_OPTIONS as readonly string[]).includes(text(raw.years)) ? text(raw.years) : '',
    country: text(raw.country).slice(0, 80),
    workType: (WORK_TYPE_OPTIONS as string[]).includes(workType) ? (workType as WorkArrangement) : '',
    employmentType: (EMPLOYMENT_TYPE_OPTIONS as readonly string[]).includes(employmentType)
      ? (employmentType as EmploymentType)
      : '',
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
  }
}

/** Account metadata first, then this device's copy, then an empty summary. */
export function readCareer(user: User | null): CareerProfile {
  if (!user) return emptyCareer()
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>
  const fromAccount = normalise(meta.career)
  if (fromAccount) return fromAccount
  try {
    const raw = localStorage.getItem(cacheKey(user.id))
    if (raw) {
      const fromDevice = normalise(JSON.parse(raw))
      if (fromDevice) return fromDevice
    }
  } catch {
    // Private mode or bad JSON: fall through to the empty summary.
  }
  return emptyCareer()
}

export async function saveCareer(profile: CareerProfile, user: User | null): Promise<CareerSaveResult> {
  const next: CareerProfile = { ...profile, updatedAt: Date.now() }
  try {
    if (user) localStorage.setItem(cacheKey(user.id), JSON.stringify(next))
  } catch {
    // The account copy below is still the source of truth.
  }
  const { error } = await supabase.auth.updateUser({ data: { career: next } })
  if (error) return { ok: false, message: error.message }
  return { ok: true, profile: next }
}
