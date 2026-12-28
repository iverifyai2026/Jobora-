/**
 * The resume form data, its defaults and the browser-only save.
 *
 * The resume stays in localStorage on the visitor's device. Nothing is sent to
 * a server.
 */

export type ResumeTemplate = 'classic' | 'modern'

export type WorkEntry = {
  id: string
  role: string
  company: string
  start: string
  end: string
  details: string
}

export type EducationEntry = {
  id: string
  qualification: string
  school: string
  start: string
  end: string
}

export type ResumeData = {
  template: ResumeTemplate
  fullName: string
  headline: string
  email: string
  phone: string
  location: string
  links: string
  summary: string
  work: WorkEntry[]
  education: EducationEntry[]
  skills: string
}

export const RESUME_STORAGE_KEY = 'jobora-resume-builder-v1'

let idCounter = 0

function nextId(prefix: string): string {
  idCounter += 1
  return `${prefix}-${Date.now().toString(36)}-${idCounter}`
}

export function newWorkEntry(): WorkEntry {
  return { id: nextId('work'), role: '', company: '', start: '', end: '', details: '' }
}

export function newEducationEntry(): EducationEntry {
  return { id: nextId('edu'), qualification: '', school: '', start: '', end: '' }
}

export function defaultResume(): ResumeData {
  return {
    template: 'classic',
    fullName: '',
    headline: '',
    email: '',
    phone: '',
    location: '',
    links: '',
    summary: '',
    work: [newWorkEntry()],
    education: [newEducationEntry()],
    skills: '',
  }
}

function readText(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function readWork(value: unknown): WorkEntry[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      id: readText(item.id) || nextId('work'),
      role: readText(item.role),
      company: readText(item.company),
      start: readText(item.start),
      end: readText(item.end),
      details: readText(item.details),
    }))
}

function readEducation(value: unknown): EducationEntry[] {
  if (!Array.isArray(value)) return []
  return value
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === 'object')
    .map((item) => ({
      id: readText(item.id) || nextId('edu'),
      qualification: readText(item.qualification),
      school: readText(item.school),
      start: readText(item.start),
      end: readText(item.end),
    }))
}

/** Read the saved resume from this browser, or start empty. */
export function loadResume(): ResumeData {
  const base = defaultResume()
  if (typeof window === 'undefined') return base
  try {
    const raw = window.localStorage.getItem(RESUME_STORAGE_KEY)
    if (!raw) return base
    const parsed = JSON.parse(raw) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object') return base
    const work = readWork(parsed.work)
    const education = readEducation(parsed.education)
    return {
      template: parsed.template === 'modern' ? 'modern' : 'classic',
      fullName: readText(parsed.fullName),
      headline: readText(parsed.headline),
      email: readText(parsed.email),
      phone: readText(parsed.phone),
      location: readText(parsed.location),
      links: readText(parsed.links),
      summary: readText(parsed.summary),
      work: work.length > 0 ? work : [newWorkEntry()],
      education: education.length > 0 ? education : [newEducationEntry()],
      skills: readText(parsed.skills),
    }
  } catch {
    return base
  }
}

/** Save the resume in this browser. A blocked storage area is not an error. */
export function saveResume(data: ResumeData): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(RESUME_STORAGE_KEY, JSON.stringify(data))
  } catch {
    // Private mode or full storage: the form still works for this visit.
  }
}

export function clearSavedResume(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(RESUME_STORAGE_KEY)
  } catch {
    // Nothing to remove.
  }
}

/** Skills typed with commas, semicolons or new lines, as a clean list. */
export function skillList(skills: string): string[] {
  return skills
    .split(/[,;\n]/)
    .map((skill) => skill.trim().replace(/^[-•*]\s*/, ''))
    .filter(Boolean)
}

/** Description lines, one bullet each. A leading bullet mark is removed. */
export function detailLines(details: string): string[] {
  return details
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-•*]\s*/, ''))
    .filter(Boolean)
}

export function workHasContent(entry: WorkEntry): boolean {
  return Boolean(
    entry.role.trim() ||
      entry.company.trim() ||
      entry.start.trim() ||
      entry.end.trim() ||
      entry.details.trim(),
  )
}

export function educationHasContent(entry: EducationEntry): boolean {
  return Boolean(
    entry.qualification.trim() ||
      entry.school.trim() ||
      entry.start.trim() ||
      entry.end.trim(),
  )
}

/** "2022 – 2025", "2022 – Present", "2022" or an empty string. */
export function dateRange(start: string, end: string): string {
  const from = start.trim()
  const to = end.trim()
  if (from && to) return `${from} – ${to}`
  if (from) return from
  if (to) return to
  return ''
}
