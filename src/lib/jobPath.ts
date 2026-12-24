/** The address of one job page: /job/<id>, with the ID escaped for a URL. */
export function jobPath(id: string): string {
  return `/job/${encodeURIComponent(id)}`
}

/** The job ID from a raw pathname like /job/freehire%3Aabc. Keeps the ID's case. */
export function jobIdFromPath(pathname: string): string | null {
  const clean = pathname.replace(/\/+$/, '')
  if (!/^\/job\//i.test(clean)) return null
  const raw = clean.slice('/job/'.length)
  if (!raw) return null
  try {
    const id = decodeURIComponent(raw).trim()
    return id || null
  } catch {
    return null
  }
}
