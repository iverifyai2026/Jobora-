// Jobora interval scrape system (work 1h, rest 1h, work 1h, rest 2h; repeats every 5 hours).
// Reads public.scrape_progress before every run, works only in work slots,
// saves progress after every company, and does light cleanup only in rest slots.
const SB = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '')
const KEY = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim()
const GROUP_SIZE = 150
const BATCH_MAX = 8
const BUDGET_MS = 18000
const FULL_LIMIT = 1600000
const CYCLE_MS = 5 * 60 * 60 * 1000
const ATS_LIST = ['greenhouse', 'lever', 'ashby']
const H = (e = {}) => ({ apikey: KEY, authorization: `Bearer ${KEY}`, accept: 'application/json', ...e })
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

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

async function fetchText(url, timeoutMs = 30000) {
  let err
  for (let a = 0; a < 2; a++) {
    const c = new AbortController()
    const t = setTimeout(() => c.abort(), timeoutMs)
    let wait = 2000
    try {
      const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'jobora-scrape/1.0' }, signal: c.signal })
      if (r.ok) return await r.text()
      if (r.status === 404) {
        const e = new Error('HTTP 404')
        e.invalid = true
        throw e
      }
      if (r.status === 429) { err = new Error('HTTP 429 (rate limited)'); wait = 10000 }
      else if (r.status >= 500) err = new Error(`HTTP ${r.status}`)
      else throw new Error(`HTTP ${r.status}`)
    } catch (e) {
      if (e && e.invalid) throw e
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
  for (const part of chunks(urls, 40)) {
    const q = new URLSearchParams()
    q.set('job_url', inF(part))
    await sb(`jobs?${q}`, { method: 'PATCH', headers: { 'content-type': 'application/json', prefer: 'return=minimal' }, body: JSON.stringify(body) })
  }
}

async function insert(rows) {
  let n = 0
  for (const part of chunks(rows, 100)) {
    try {
      await sb('jobs?on_conflict=job_url', {
        method: 'POST',
        headers: { 'content-type': 'application/json', prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify(part),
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
    for (const r of rows) m.set(r.job_url, r.is_active)
    if (rows.length < 1000) break
  }
  return m
}

function mapOne(c, j, groupNumber) {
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
    company_slug: c.slug, is_active: true, group_number: groupNumber,
  }
}

function mapAll(c, text, groupNumber) {
  let data
  try { data = JSON.parse(text) } catch { return [] }
  const raw = c.ats === 'lever' ? (Array.isArray(data) ? data : []) : (Array.isArray(data?.jobs) ? data.jobs : [])
  const out = []
  const seen = new Set()
  for (const j of raw) {
    const row = mapOne(c, j || {}, groupNumber)
    if (row && !seen.has(row.job_url)) { seen.add(row.job_url); out.push(row) }
  }
  return out
}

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

function heuristicRow(c, text, url, groupNumber) {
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
    company_slug: c.slug, is_active: true, group_number: groupNumber,
  }
}

const endpoint = (c) => {
  const s = encodeURIComponent(c.slug)
  if (c.ats === 'greenhouse') return `https://boards-api.greenhouse.io/v1/boards/${s}/jobs`
  if (c.ats === 'lever') return `https://${c.eu ? 'api.eu.lever.co' : 'api.lever.co'}/v0/postings/${s}?mode=json`
  return `https://api.ashbyhq.com/posting-api/job-board/${s}`
}

async function logFailure(slug, atsSystem, reason) {
  try {
    await sb('scrape_failures', {
      method: 'POST',
      headers: { 'content-type': 'application/json', prefer: 'return=minimal' },
      body: JSON.stringify({ company_slug: slug, ats_system: atsSystem, reason: String(reason).slice(0, 300) }),
    })
  } catch { /* failure log is best effort */ }
}

async function processCompany(company, groupNumber) {
  if (company.slug_invalid === true) return { outcome: 'skipped' }
  if (!company.slug) {
    await sb(`companies_to_track?id=eq.${company.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json', prefer: 'return=minimal' }, body: JSON.stringify({ slug_invalid: true }) })
    await logFailure(company.slug || '', company.ats_system || '', 'empty slug')
    return { outcome: 'invalid' }
  }
  const raw = String(company.ats_system ?? '').trim().toLowerCase()
  const ats = ATS_LIST.find((n) => raw === n || raw.startsWith(`${n}_`) || raw.includes(n))
  if (!ats) return { outcome: 'skipped' }
  const c = {
    id: company.id, company_name: company.company_name, ats,
    eu: raw.startsWith('lever-eu') || raw.includes('-eu'), slug: company.slug,
  }

  const stored = await storedMap({ company_slug: c.slug, source_ats: c.ats })
  let text
  try {
    text = await fetchText(endpoint(c))
  } catch (e) {
    if (e && e.invalid) {
      await sb(`companies_to_track?id=eq.${company.id}`, { method: 'PATCH', headers: { 'content-type': 'application/json', prefer: 'return=minimal' }, body: JSON.stringify({ slug_invalid: true }) })
      await logFailure(c.slug, raw, 'HTTP 404')
      return { outcome: 'invalid' }
    }
    await logFailure(c.slug, raw, e instanceof Error ? e.message : 'fetch failed')
    return { outcome: 'failed' }
  }

  const urls = extractUrls(text, c.ats)
  const added = []
  const reopen = []
  for (const u of urls) {
    if (!stored.has(u)) added.push(u)
    else if (stored.get(u) !== true) reopen.push(u)
  }
  const close = []
  for (const [u, a] of stored) if (a === true && !urls.has(u)) close.push(u)

  let rows = []
  if (added.length) {
    const addedSet = new Set(added)
    if (text.length <= FULL_LIMIT) {
      rows = mapAll(c, text, groupNumber).filter((r) => addedSet.has(r.job_url))
    } else {
      for (const u of added) {
        let row = null
        if (c.ats !== 'ashby') {
          const startKey = c.ats === 'greenhouse' ? '{"absolute_url":' : '{"additional":'
          const endKey = c.ats === 'greenhouse' ? '},{"absolute_url":' : '},{"additional":'
          const posU = text.indexOf(u)
          const st = text.lastIndexOf(startKey, posU)
          const en = text.indexOf(endKey, posU)
          if (st !== -1 && en > st) {
            try { row = mapOne(c, JSON.parse(text.slice(st, en + 1)), groupNumber) } catch { row = null }
          }
        }
        if (!row) row = heuristicRow(c, text, u, groupNumber)
        if (row) rows.push(row)
      }
    }
  }
  const inserted = rows.length ? await insert(rows) : 0
  if (reopen.length) await patch(reopen, { is_active: true })
  if (close.length) await patch(close, { is_active: false })
  return { outcome: 'ok', found: urls.size, inserted, reopened: reopen.length, closed: close.length }
}

function getSlot(anchorMs, now) {
  const m = (((now - anchorMs) % CYCLE_MS) + CYCLE_MS) % CYCLE_MS
  if (m < 3600000) return { phase: 'work', label: 'work-1', slotStart: now - m }
  if (m < 7200000) return { phase: 'rest', label: 'rest-1h', slotStart: now - (m - 3600000) }
  if (m < 10800000) return { phase: 'work', label: 'work-2', slotStart: now - (m - 7200000) }
  return { phase: 'rest', label: 'rest-2h', slotStart: now - (m - 10800000) }
}

async function saveProgress(patchBody) {
  await sb('scrape_progress?id=eq.1', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', prefer: 'return=minimal' },
    body: JSON.stringify(patchBody),
  })
}

async function doWork(prog, slot, now) {
  const lastRunMs = prog.last_run_time ? new Date(prog.last_run_time).getTime() : 0
  if (prog.status === 'group_completed' && lastRunMs >= slot.slotStart) {
    return { ok: true, action: 'idle', phase: slot.label, reason: 'group already completed in this work slot', last_group_completed: prog.last_group_completed }
  }

  const maxRows = await sbj('companies_to_track?select=group_number&is_active=eq.true&group_number=not.is.null&order=group_number.desc&limit=1')
  const maxGroup = Number(maxRows?.[0]?.group_number || 0)
  let group = Number(prog.last_group_completed || 0) + 1
  if (group > maxGroup) {
    await saveProgress({ last_group_completed: 0, last_company_index: 0, status: 'cycle_completed', last_run_time: new Date(now).toISOString() })
    return { ok: true, action: 'cycle_completed', max_group: maxGroup, last_group_completed: 0 }
  }

  const q = new URLSearchParams()
  q.set('select', 'id,company_name,ats_system,slug,open_jobs,slug_invalid')
  q.set('is_active', 'eq.true')
  q.set('group_number', `eq.${group}`)
  q.set('order', 'open_jobs.desc.nullslast,id.asc')
  q.set('limit', String(GROUP_SIZE))
  const companies = await sbj(`companies_to_track?${q}`)
  if (!companies.length) {
    await saveProgress({ last_group_completed: group, last_company_index: 0, status: 'group_completed', last_run_time: new Date(now).toISOString() })
    return { ok: true, action: 'empty_group', group, group_completed: true }
  }

  let startIdx = Number(prog.last_company_index || 0)
  if (startIdx >= companies.length) startIdx = 0
  let totalSaved = Number(prog.total_jobs_saved || 0)
  const stats = { processed: 0, succeeded: 0, failed: 0, invalid: 0, skipped: 0, new_jobs: 0, new_jobs_total: 0, reopened: 0, closed: 0 }
  let completed = false
  const started = Date.now()

  for (let i = startIdx; i < companies.length && i < startIdx + BATCH_MAX; i++) {
    if (Date.now() - started > BUDGET_MS) break
    const company = companies[i]
    let res
    try {
      res = await processCompany(company, group)
    } catch (e) {
      await logFailure(company.slug || '', company.ats_system || '', e instanceof Error ? e.message : 'error')
      res = { outcome: 'failed' }
    }
    stats.processed++
    if (res.outcome === 'ok') stats.succeeded++
    else if (res.outcome === 'invalid') stats.invalid++
    else if (res.outcome === 'skipped') stats.skipped++
    else stats.failed++
    if (res.inserted) { stats.new_jobs += res.inserted; totalSaved += res.inserted }
    if (res.reopened) stats.reopened += res.reopened
    if (res.closed) stats.closed += res.closed

    const nextIdx = i + 1
    completed = nextIdx >= companies.length
    await saveProgress({
      last_group_completed: completed ? group : Number(prog.last_group_completed || 0),
      last_company_index: completed ? 0 : nextIdx,
      last_run_time: new Date().toISOString(),
      status: completed ? 'group_completed' : 'working',
      total_jobs_saved: totalSaved,
    })
    if (completed) break
  }

  return {
    ok: true, action: 'work', phase: slot.label, group, companies_in_group: companies.length,
    start_index: startIdx, ...stats, group_completed: completed,
    last_group_completed: completed ? group : Number(prog.last_group_completed || 0),
    last_company_index: completed ? 0 : startIdx + stats.processed,
    total_jobs_saved: totalSaved,
  }
}

async function doRest(prog, slot, now) {
  const cutoff60 = new Date(now - 60 * 86400000).toISOString()
  const cutoff7 = new Date(now - 7 * 86400000).toISOString()
  // 1) Duplicate job_url rows cannot exist because job_url has a UNIQUE constraint.
  // 2) Mark jobs with posted_date older than 60 days as inactive, in small batches.
  const q = new URLSearchParams()
  q.set('select', 'id')
  q.set('is_active', 'eq.true')
  q.set('posted_date', `lt.${cutoff60}`)
  q.set('limit', '1500')
  const ids = (await sbj(`jobs?${q}`)).map((r) => r.id)
  let deactivated = 0
  for (const part of chunks(ids, 500)) {
    await sb(`jobs?id=in.(${part.join(',')})`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', prefer: 'return=minimal' },
      body: JSON.stringify({ is_active: false }),
    })
    deactivated += part.length
  }
  // 4) Clean old failed logs once no old jobs are left.
  if (ids.length === 0) {
    await sb(`scrape_failures?created_at=lt.${encodeURIComponent(cutoff7)}`, {
      method: 'DELETE',
      headers: { prefer: 'return=minimal' },
    })
  }
  // 3) Update scrape_progress.
  await saveProgress({ status: 'resting', last_run_time: new Date(now).toISOString() })
  return {
    ok: true, action: ids.length ? 'rest_cleanup' : 'rest', phase: slot.label, maintenance_done: ids.length === 0,
    old_jobs_cutoff: cutoff60, deactivated_this_call: deactivated, failures_cleaned_before: ids.length === 0 ? cutoff7 : null,
    last_group_completed: prog.last_group_completed, last_company_index: prog.last_company_index,
    total_jobs_saved: prog.total_jobs_saved,
  }
}

Deno.serve(async () => {
  try {
    const now = Date.now()
    const sched = (await sbj('scrape_schedule?id=eq.1&select=anchor_time'))?.[0]
    if (!sched) return new Response(JSON.stringify({ ok: false, error: 'scrape_schedule is empty' }), { status: 500, headers: { 'content-type': 'application/json' } })
    const prog = (await sbj('scrape_progress?id=eq.1'))?.[0]
    if (!prog) return new Response(JSON.stringify({ ok: false, error: 'scrape_progress row 1 is missing' }), { status: 500, headers: { 'content-type': 'application/json' } })
    const slot = getSlot(new Date(sched.anchor_time).getTime(), now)
    const result = slot.phase === 'work' ? await doWork(prog, slot, now) : await doRest(prog, slot, now)
    return new Response(JSON.stringify(result), { headers: { 'content-type': 'application/json' } })
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: e instanceof Error ? e.message : 'scrape interval failed' }), { status: 500, headers: { 'content-type': 'application/json' } })
  }
})
