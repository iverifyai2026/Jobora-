// Jobora refresh function. pg_cron calls it every minute.
//
// 1. Refreshes Remotive jobs when the 6 hour window has passed.
// 2. Refreshes active ATS boards that are due (not refreshed in the last 6
//    hours), oldest first, and marks last_refreshed_at on each board.
//
// Supabase Edge Functions have a ~2 second CPU limit per worker. A full pass
// over all active boards does not fit in one invocation, so every invocation
// does a small CPU-bounded slice: it stops starting new boards when the
// measured synchronous work or wall time reaches its budget. The next minute
// continues with the boards that are still due. Because boards are picked by
// last_refreshed_at (oldest first), large boards are not skipped and every
// board is refreshed inside its 6 hour window.
const SB = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '')
const KEY = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim()
const T0 = Date.now()
const WALL_START_MS = 30000
const CPU_BUDGET_MS = 600
const CONCURRENCY = 2
const REFRESH_EVERY_MS = 6 * 60 * 60 * 1000
const LOCK_TTL_MS = 150000
const FULL_LIMIT = 1600000
const SMALL_ADD_LIMIT = 8
const ROUND_LIMIT = 60
const ATS = ['greenhouse', 'lever', 'ashby']
const H = (e = {}) => ({ apikey: KEY, authorization: `Bearer ${KEY}`, accept: 'application/json', ...e })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// Measured synchronous work in this invocation. JavaScript runs on one
// thread, so the wall time of a synchronous block is CPU time (plus GC).
let cpuMs = 0
function sync(fn) {
  const t = performance.now()
  try {
    return fn()
  } finally {
    cpuMs += performance.now() - t
  }
}

async function sb(path, init = {}, retries = 2) {
  let err
  for (let a = 0; a <= retries; a++) {
    if (a > 0) await sleep(500 * a)
    const c = new AbortController()
    const t = setTimeout(() => c.abort(), 30000)
    try {
      const r = await fetch(`${SB}/rest/v1/${path}`, { ...init, headers: H(init.headers || {}), signal: c.signal })
      if (r.ok) return r
      err = new Error(`Supabase ${path.split('?')[0]} ${r.status}`)
      if (r.status < 500 && r.status !== 429) break
    } catch (e) {
      err = e
    } finally {
      clearTimeout(t)
    }
  }
  throw err || new Error('Supabase request failed')
}
const sbj = async (path, init = {}) => (await sb(path, init)).json()

async function fetchText(url, timeoutMs = 25000) {
  let err
  for (let a = 0; a < 2; a++) {
    const c = new AbortController()
    const t = setTimeout(() => c.abort(), timeoutMs)
    let wait = 2000
    try {
      const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'jobora-refresh/1.0' }, signal: c.signal })
      if (r.ok) return await r.text()
      if (r.status === 429) { err = new Error('HTTP 429'); wait = 10000 }
      else if (r.status >= 500) err = new Error(`HTTP ${r.status}`)
      else throw new Error(`HTTP ${r.status}`)
    } catch (e) {
      if (e instanceof Error && /^HTTP 4\d\d/.test(e.message) && !e.message.includes('429')) throw e
      err = e
    } finally {
      clearTimeout(t)
    }
    if (a === 0) await sleep(wait)
  }
  throw err || new Error('fetch failed')
}

const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null)
const iso = (v) => {
  if (v === null || v === undefined || v === '') return null
  const d = new Date(typeof v === 'string' && /^\d+$/.test(v) ? Number(v) : v)
  return isNaN(d.getTime()) ? null : d.toISOString()
}
const chunks = (a, n) => { const o = []; for (let i = 0; i < a.length; i += n) o.push(a.slice(i, i + n)); return o }
async function pool(items, limit, fn) {
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; await fn(items[i]) }
  }))
}
const inF = (v) => `in.(${v.map((x) => `"${x.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`).join(',')})`

async function patch(urls, body) {
  const payload = JSON.stringify(body)
  for (const part of chunks(urls, 80)) {
    const q = new URLSearchParams()
    q.set('job_url', inF(part))
    await sb(`jobs?${q}`, { method: 'PATCH', headers: { 'content-type': 'application/json', prefer: 'return=minimal' }, body: payload })
  }
}

async function insert(rows) {
  let n = 0
  for (const part of chunks(rows, 100)) {
    try {
      const body = sync(() => JSON.stringify(part))
      await sb('jobs?on_conflict=job_url', {
        method: 'POST',
        headers: { 'content-type': 'application/json', prefer: 'resolution=ignore-duplicates,return=minimal' },
        body,
      })
      n += part.length
    } catch (e) {
      console.warn('insert failed:', e instanceof Error ? e.message : e)
    }
  }
  return n
}

async function storedMap(filters) {
  const m = new Map()
  for (let off = 0; ; off += 1000) {
    const q = new URLSearchParams()
    q.set('select', 'job_url,is_active')
    for (const [k, v] of Object.entries(filters)) q.set(k, `eq.${v}`)
    q.set('order', 'job_url.asc')
    q.set('limit', '1000')
    q.set('offset', String(off))
    const rows = await sbj(`jobs?${q}`)
    sync(() => { for (const r of rows) m.set(r.job_url, r.is_active) })
    if (rows.length < 1000) break
  }
  return m
}

async function syncRows(jobs, stored) {
  const diff = sync(() => {
    const cur = new Set(jobs.map((j) => j.job_url))
    const add = jobs.filter((j) => !stored.has(j.job_url))
    const reopen = jobs.filter((j) => stored.has(j.job_url) && stored.get(j.job_url) !== true).map((j) => j.job_url)
    const close = [...stored.entries()].filter(([u, a]) => a === true && !cur.has(u)).map(([u]) => u)
    return { add, reopen, close }
  })
  const inserted = diff.add.length ? await insert(diff.add) : 0
  if (diff.reopen.length) await patch(diff.reopen, { is_active: true })
  if (diff.close.length) await patch(diff.close, { is_active: false })
  return { found: jobs.length, inserted, reopened: diff.reopen.length, closed: diff.close.length }
}

const endpoint = (c) => {
  const s = encodeURIComponent(c.slug)
  if (c.ats === 'greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${s}/jobs`
  if (c.ats === 'lever') return `https://${c.eu ? 'api.eu.lever.co' : 'api.lever.co'}/v0/postings/${s}?mode=json`
  return `https://api.ashbyhq.com/posting-api/job-board/${s}`
}

function mapOne(c, j) {
  let title, url, loc, type = null, dept = null, desc = null, date = null
  if (c.ats === 'greenhouse') {
    title = str(j.title); url = str(j.absolute_url); loc = str(j.location?.name)
    dept = str(j.departments?.[0]?.name); desc = str(j.content); date = iso(j.updated_at)
  } else if (c.ats === 'lever') {
    title = str(j.text); url = str(j.hostedUrl); loc = str(j.categories?.location)
    type = str(j.categories?.commitment); dept = str(j.categories?.team); desc = str(j.descriptionPlain); date = iso(j.createdAt)
  } else {
    title = str(j.title); url = str(j.jobUrl); loc = str(j.location)
    type = str(j.employmentType); dept = str(j.department); desc = str(j.descriptionHtml); date = iso(j.publishedAt)
  }
  if (!title || !url) return null
  return {
    company_name: c.company_name, job_title: title, job_url: url, location: loc, job_type: type,
    department: dept, description: desc, posted_date: date, source_ats: c.ats,
    company_slug: c.slug, is_active: true, group_number: null,
  }
}

function mapAll(c, text) {
  let data
  try { data = JSON.parse(text) } catch { return [] }
  const raw = c.ats === 'lever' ? (Array.isArray(data) ? data : []) : (Array.isArray(data?.jobs) ? data.jobs : [])
  const out = []
  const seen = new Set()
  for (const j of raw) {
    const row = mapOne(c, j || {})
    if (row && !seen.has(row.job_url)) { seen.add(row.job_url); out.push(row) }
  }
  return out
}

// Read a JSON string value starting just after its opening quote.
function readStr(s, i) {
  let out = ''
  while (i < s.length) {
    const ch = s[i]
    if (ch === '"') return { value: out, end: i + 1 }
    if (ch === '\\') {
      const nx = s[i + 1]
      if (nx === 'u') { out += String.fromCharCode(parseInt(s.slice(i + 2, i + 6), 16)); i += 6; continue }
      out += nx === 'n' ? '\n' : nx === 't' ? '\t' : nx === 'r' ? '\r' : nx
      i += 2
      continue
    }
    out += ch
    i++
  }
  return null
}

function extractUrls(text, ats) {
  const key = ats === 'greenhouse' ? '"absolute_url":"' : ats === 'lever' ? '"hostedUrl":"' : '"jobUrl":"'
  const urls = new Set()
  let pos = 0
  for (;;) {
    const i = text.indexOf(key, pos)
    if (i === -1) break
    const r = readStr(text, i + key.length)
    if (r) { if (r.value) urls.add(r.value); pos = r.end } else pos = i + key.length
  }
  return urls
}

function field(win, key) {
  const k = `"${key}":"`
  const i = win.indexOf(k)
  if (i === -1) return null
  const r = readStr(win, i + k.length)
  return r ? str(r.value) : null
}

// Build a job row from the text around its URL (fallback for very large boards).
function heuristicRow(c, text, url) {
  const idx = text.indexOf(url)
  if (idx === -1) return null
  const win = text.slice(Math.max(0, idx - 6000), idx + 6000)
  let title = null, loc = null, type = null, dept = null, desc = null, date = null
  if (c.ats === 'greenhouse') {
    title = field(win, 'title'); desc = field(win, 'content'); date = iso(field(win, 'updated_at'))
    const l = win.indexOf('"location":{'); if (l !== -1) loc = field(win.slice(l, l + 400), 'name')
    const d = win.indexOf('"departments":['); if (d !== -1) dept = field(win.slice(d, d + 500), 'name')
  } else if (c.ats === 'lever') {
    title = field(win, 'text'); desc = field(win, 'descriptionPlain')
    const m = win.match(/"createdAt":(\d+)/); date = m ? iso(m[1]) : null
    const q = win.indexOf('"categories":{')
    if (q !== -1) {
      const sub = win.slice(q, q + 900)
      loc = field(sub, 'location'); type = field(sub, 'commitment'); dept = field(sub, 'team')
    }
  } else {
    title = field(win, 'title'); loc = field(win, 'location'); type = field(win, 'employmentType')
    dept = field(win, 'department'); desc = field(win, 'descriptionHtml'); date = iso(field(win, 'publishedAt'))
  }
  if (!title) return null
  return {
    company_name: c.company_name, job_title: title, job_url: url, location: loc, job_type: type,
    department: dept, description: desc, posted_date: date, source_ats: c.ats,
    company_slug: c.slug, is_active: true, group_number: null,
  }
}

// Walk the job array of a very large board once and parse only the objects
// whose URL is wanted. This keeps memory low and is linear in the text size,
// even when a large board has hundreds of new jobs.
function eachLargeJob(c, text, wanted, onRow) {
  let i
  if (c.ats === 'lever') {
    i = text.indexOf('[')
    if (i === -1) return
    i++
  } else {
    const k = text.indexOf('"jobs":[')
    if (k === -1) return
    i = k + 8
  }
  const urlKey = c.ats === 'greenhouse' ? '"absolute_url":"' : c.ats === 'lever' ? '"hostedUrl":"' : '"jobUrl":"'
  const n = text.length
  while (i < n) {
    while (i < n && (text[i] === ' ' || text[i] === ',' || text[i] === '\n' || text[i] === '\r' || text[i] === '\t')) i++
    if (i >= n || text[i] !== '{') break
    const start = i
    let depth = 0, inStr = false, esc = false
    for (; i < n; i++) {
      const ch = text[i]
      if (inStr) {
        if (esc) esc = false
        else if (ch === '\\') esc = true
        else if (ch === '"') inStr = false
      } else if (ch === '"') inStr = true
      else if (ch === '{') depth++
      else if (ch === '}') { depth--; if (depth === 0) { i++; break } }
    }
    const end = i
    const uIdx = text.indexOf(urlKey, start)
    let url = null
    if (uIdx !== -1 && uIdx < end) {
      const r = readStr(text, uIdx + urlKey.length)
      if (r) url = r.value
    }
    if (url && wanted.has(url)) {
      try {
        const row = mapOne(c, JSON.parse(text.slice(start, end)))
        if (row) onRow(row)
      } catch { /* skip one bad object */ }
    }
    if (i <= start) break
  }
}

async function doCompany(c, s) {
  if (!c.slug) { s.failed++; return }
  const text = await fetchText(endpoint(c))
  // Decoding a large response body also costs CPU; account for it.
  cpuMs += Math.ceil(text.length / 300000)
  const stored = await storedMap({ company_slug: c.slug, source_ats: c.ats })
  const urls = sync(() => extractUrls(text, c.ats))
  if (!urls.size) { s.failed++; return }
  const diff = sync(() => {
    const added = []
    const reopen = []
    for (const u of urls) {
      if (!stored.has(u)) added.push(u)
      else if (stored.get(u) !== true) reopen.push(u)
    }
    const close = []
    for (const [u, a] of stored) if (a === true && !urls.has(u)) close.push(u)
    return { added, reopen, close }
  })
  const { added, reopen, close } = diff

  let rows = []
  if (added.length) {
    const addedSet = new Set(added)
    if (text.length <= FULL_LIMIT) {
      rows = sync(() => mapAll(c, text).filter((r) => addedSet.has(r.job_url)))
    } else if (added.length <= SMALL_ADD_LIMIT) {
      rows = sync(() => {
        const out = []
        for (const u of added) {
          let row = null
          if (c.ats !== 'ashby') {
            const startKey = c.ats === 'greenhouse' ? '{"absolute_url":' : '{"additional":'
            const endKey = c.ats === 'greenhouse' ? '},{"absolute_url":' : '},{"additional":'
            const posU = text.indexOf(u)
            const st = text.lastIndexOf(startKey, posU)
            const en = text.indexOf(endKey, posU)
            if (st !== -1 && en > st) {
              try { row = mapOne(c, JSON.parse(text.slice(st, en + 1))) } catch { row = null }
            }
          }
          if (!row) row = heuristicRow(c, text, u)
          if (row) out.push(row)
        }
        return out
      })
    } else {
      rows = sync(() => {
        const out = []
        eachLargeJob(c, text, addedSet, (row) => out.push(row))
        return out
      })
    }
  }
  const inserted = rows.length ? await insert(rows) : 0
  if (reopen.length) await patch(reopen, { is_active: true })
  if (close.length) await patch(close, { is_active: false })
  s.ok++; s.found += urls.size; s.inserted += inserted; s.reopened += reopen.length; s.closed += close.length
}

async function doRemotive(sum) {
  const text = await fetchText('https://remotive.com/api/remote-jobs', 25000)
  const jobs = sync(() => {
    let p
    try { p = JSON.parse(text) } catch { return [] }
    const raw = Array.isArray(p?.jobs) ? p.jobs : []
    const out = []
    const seen = new Set()
    for (const item of raw) {
      const j = item || {}
      const title = str(j.title), url = str(j.url), company = str(j.company_name)
      if (!title || !url || !company || seen.has(url)) continue
      seen.add(url)
      out.push({
        company_name: company, job_title: title, job_url: url, location: str(j.candidate_required_location),
        job_type: str(j.job_type), department: str(j.category), description: str(j.description),
        posted_date: iso(j.publication_date), source_ats: 'remotive', company_slug: company.trim().toLowerCase(),
        is_active: true, group_number: null,
      })
    }
    return out
  })
  const r = await syncRows(jobs, await storedMap({ source_ats: 'remotive' }))
  sum.remotive_found = r.found
  sum.remotive_inserted = r.inserted
  sum.remotive_reopened = r.reopened
  sum.remotive_closed = r.closed
}

async function statePatch(body) {
  await sb('jobs_refresh_state?id=eq.1', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', prefer: 'return=minimal' },
    body: JSON.stringify(body),
  })
}

async function acquireLock(owner) {
  const q = new URLSearchParams()
  q.set('id', 'eq.1')
  q.set('or', `(lock_until.is.null,lock_until.lt.${new Date().toISOString()})`)
  q.set('select', 'id,cursor,remotive_refreshed_at')
  const rows = await sbj(`jobs_refresh_state?${q}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', prefer: 'return=representation' },
    body: JSON.stringify({ lock_owner: owner, lock_until: new Date(Date.now() + LOCK_TTL_MS).toISOString() }),
  })
  return Array.isArray(rows) && rows.length ? rows[0] : null
}

async function releaseLock(owner) {
  await sb(`jobs_refresh_state?id=eq.1&lock_owner=eq.${encodeURIComponent(owner)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', prefer: 'return=minimal' },
    body: JSON.stringify({ lock_owner: null, lock_until: null }),
  })
}

async function run() {
  const summary = {
    ats_companies: 0, ats_ok: 0, ats_failed: 0, ats_jobs_found: 0, ats_inserted: 0, ats_reopened: 0, ats_closed: 0,
    remotive_found: 0, remotive_inserted: 0, remotive_reopened: 0, remotive_closed: 0,
    cursor: 0, cycle_complete: false, elapsed_ms: 0, cpu_ms: 0,
  }
  const owner = crypto.randomUUID()
  const state = await acquireLock(owner)
  if (!state) return { skipped: 'another refresh is running' }

  let cursor = Number(state.cursor || 0)
  const s = { ok: 0, failed: 0, found: 0, inserted: 0, reopened: 0, closed: 0 }
  let attempted = 0
  try {
    // Remotive is a full list; refresh it once per 6 hour window.
    const lastRemotive = state.remotive_refreshed_at ? new Date(state.remotive_refreshed_at).getTime() : 0
    if (!lastRemotive || Date.now() - lastRemotive >= REFRESH_EVERY_MS) {
      try {
        await doRemotive(summary)
        await statePatch({ remotive_refreshed_at: new Date().toISOString() })
      } catch (e) {
        console.warn('remotive failed:', e instanceof Error ? e.message : e)
      }
    }

    for (let round = 0; round < ROUND_LIMIT; round++) {
      if (Date.now() - T0 >= WALL_START_MS || cpuMs >= CPU_BUDGET_MS) break
      const cutoff = new Date(Date.now() - REFRESH_EVERY_MS).toISOString()
      const q = new URLSearchParams()
      q.set('select', 'id,company_name,ats_system,slug')
      q.set('is_active', 'eq.true')
      q.set('slug_invalid', 'eq.false')
      q.set('or', `(last_refreshed_at.is.null,last_refreshed_at.lt.${cutoff})`)
      q.set('order', 'last_refreshed_at.asc.nullsfirst,id.asc')
      q.set('limit', '40')
      const rows = await sbj(`companies_to_track?${q}`)
      if (!rows.length) { summary.cycle_complete = true; break }

      const list = []
      for (const r of rows) {
        const raw = String(r.ats_system ?? '').trim().toLowerCase()
        const ats = ATS.find((n) => raw === n || raw.startsWith(`${n}_`) || raw.includes(n))
        const id = Number(r.id)
        if (!ats || !isFinite(id)) continue
        list.push({ id, company_name: String(r.company_name ?? '').trim(), ats, eu: raw.startsWith('lever-eu') || raw.includes('-eu'), slug: String(r.slug ?? '').trim() })
      }
      if (!list.length) break

      const before = attempted
      await pool(list, CONCURRENCY, async (c) => {
        if (Date.now() - T0 >= WALL_START_MS || cpuMs >= CPU_BUDGET_MS) return
        summary.ats_companies++
        try {
          await doCompany(c, s)
        } catch (e) {
          s.failed++
          console.warn('board failed:', c.slug, e instanceof Error ? e.message : e)
        }
        attempted++
        cursor = c.id
        // Mark the attempt so this board rotates to the back of the queue.
        // A failed board is retried on its next 6 hour turn, not every minute.
        await sb(`companies_to_track?id=eq.${c.id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json', prefer: 'return=minimal' },
          body: JSON.stringify({ last_refreshed_at: new Date().toISOString() }),
        }).catch(() => undefined)
      })

      Object.assign(summary, { ats_ok: s.ok, ats_failed: s.failed, ats_jobs_found: s.found, ats_inserted: s.inserted, ats_reopened: s.reopened, ats_closed: s.closed, cursor, elapsed_ms: Date.now() - T0, cpu_ms: Math.round(cpuMs) })
      await statePatch({ cursor, last_run_at: new Date().toISOString(), last_summary: summary })
      if (attempted === before) break
    }
  } finally {
    Object.assign(summary, { ats_ok: s.ok, ats_failed: s.failed, ats_jobs_found: s.found, ats_inserted: s.inserted, ats_reopened: s.reopened, ats_closed: s.closed, cursor, elapsed_ms: Date.now() - T0, cpu_ms: Math.round(cpuMs) })
    await statePatch({ cursor, last_run_at: new Date().toISOString(), last_summary: summary }).catch(() => undefined)
    await releaseLock(owner).catch(() => undefined)
  }
  return summary
}

Deno.serve(async (req) => {
  if (req.method !== 'POST' && req.method !== 'GET') return new Response('method not allowed', { status: 405 })
  try {
    return new Response(JSON.stringify({ ok: true, summary: await run() }), { headers: { 'content-type': 'application/json' } })
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: e instanceof Error ? e.message : 'refresh failed' }), { status: 500, headers: { 'content-type': 'application/json' } })
  }
})
