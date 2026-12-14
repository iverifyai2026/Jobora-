import { useEffect, useMemo, useRef, useState } from 'react'
import AuthPrompt from '../components/AuthPrompt'
import ListFilterCard from '../components/ListFilterCard'
import TopBar from '../components/TopBar'
import { CITIES } from '../data/cities'
import { WELL_KNOWN_EMPLOYERS, type Job } from '../data/jobs'
import { useAuth } from '../lib/auth'
import { companyLogoUrl } from '../lib/companyLogos'
import { EMPTY_FILTERS, formatNumber, matchesJob, relativePosted } from '../lib/filters'
import type { Filters } from '../lib/filters'
import { fetchFeaturedJobs, jobRepository } from '../lib/jobsRepository'
import { isEnglishListing } from '../lib/language'
import { savePendingJob } from '../lib/pendingJob'
import { useRouter } from '../lib/router'

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  )
}

function ArrowIcon() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
      <path d="M7 17 17 7M9 7h8v8" />
    </svg>
  )
}

function GlobeIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
    </svg>
  )
}

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
      <path d="M4 6h16l-6 7v5l-4 2v-7L4 6Z" />
    </svg>
  )
}

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  )
}

const KNOWN_EMPLOYERS = new Set(WELL_KNOWN_EMPLOYERS.map((name) => name.toLowerCase()))

function isKnownEmployer(name: string): boolean {
  return KNOWN_EMPLOYERS.has(name.toLowerCase())
}

/**
 * A name a visitor knows comes first, then remote roles, then roles that publish
 * a salary, then the newest. A visitor sees big employers at once, and then the
 * roles that are easiest to act on.
 */
function rank(a: Job, b: Job): number {
  const known = Number(isKnownEmployer(b.company)) - Number(isKnownEmployer(a.company))
  if (known !== 0) return known
  const remote = Number(b.workArrangement === 'Remote') - Number(a.workArrangement === 'Remote')
  if (remote !== 0) return remote
  const salary = Number(Boolean(b.salary)) - Number(Boolean(a.salary))
  if (salary !== 0) return salary
  return (a.postedDaysAgo ?? 999) - (b.postedDaysAgo ?? 999) || a.title.localeCompare(b.title)
}

/** One role can arrive twice: once from its employer board, once from the database. */
function roleKey(job: Job): string {
  return `${job.company.toLowerCase()}|${job.title.toLowerCase()}`
}

function companyColor(name: string): string {
  let hue = 0
  for (let i = 0; i < name.length; i += 1) hue = (hue * 31 + name.charCodeAt(i)) % 360
  return `hsl(${hue} 70% 58%)`
}

/**
 * The employer's own logo when the list knows its website, and a coloured
 * letter badge when it does not. A logo that fails to load falls back to the
 * letter, so a card is never left with an empty square.
 */
function CompanyLogo({ name }: { name: string }) {
  const logo = companyLogoUrl(name)
  const [failed, setFailed] = useState(false)

  if (!logo || failed) {
    return (
      <span className="company-logo" style={{ background: companyColor(name) }} aria-hidden="true">
        {name.charAt(0).toUpperCase()}
      </span>
    )
  }

  return (
    <span className="company-logo has-image" aria-hidden="true">
      <img
        src={logo}
        alt=""
        width={22}
        height={22}
        decoding="async"
        onError={() => setFailed(true)}
      />
    </span>
  )
}

/**
 * The first page. The job list comes first: remote roles, then roles with a
 * salary, and every card shows its location. The map lives behind its button.
 */
export default function JobsHomePage() {
  const { session } = useAuth()
  const { navigate } = useRouter()
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS)
  const [filterOpen, setFilterOpen] = useState(false)
  const dockRef = useRef<HTMLDivElement>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [total, setTotal] = useState(0)
  const [source, setSource] = useState<'database' | 'demo'>('database')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [askJob, setAskJob] = useState<Job | null>(null)
  const [askOpen, setAskOpen] = useState(false)
  // The board draws 60 roles at a time. The rest wait for the button, so the
  // page stays quick however many roles the database holds.
  const [shown, setShown] = useState(60)

  // Three answers, one view: the employer boards of well-known companies, the
  // remote roles, then the newest roles to fill the rest of the list. A role
  // that appears twice is shown once.
  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false
    setLoading(true)

    const base = { ...filters, q: query.trim() }
    Promise.all([
      jobRepository.list({ ...base, workType: 'Remote' }, controller.signal),
      jobRepository.list(base, controller.signal),
      fetchFeaturedJobs(controller.signal),
    ])
      .then(([remote, all, featured]) => {
        if (cancelled) return
        const featuredJobs = featured.filter((job) => matchesJob(job, base) && isEnglishListing(job))
        const featuredKeys = new Set(featuredJobs.map(roleKey))
        const seen = new Set<string>()
        const merged: Job[] = []

        for (const job of featuredJobs) {
          if (seen.has(job.id)) continue
          seen.add(job.id)
          merged.push(job)
        }
        for (const job of [...remote.jobs, ...all.jobs]) {
          if (seen.has(job.id) || featuredKeys.has(roleKey(job))) continue
          seen.add(job.id)
          merged.push(job)
        }

        setJobs(merged.filter(isEnglishListing).sort(rank))
        setShown(60)
        setTotal(all.total + featuredJobs.length)
        setSource(all.source)
        setError(null)
        setLoading(false)
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        console.error('[jobora] job board failed', reason)
        setError('Could not load the jobs. Check your connection and try again.')
        setLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [query, filters])

  // A tap outside the card and its button closes the card.
  useEffect(() => {
    if (!filterOpen) return
    function onPointerDown(event: MouseEvent) {
      if (!dockRef.current?.contains(event.target as Node)) setFilterOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [filterOpen])

  const patchFilters = (patch: Partial<Filters>) => setFilters((prev) => ({ ...prev, ...patch }))

  // How many filters are on, for the badge on the fixed button.
  const activeFilters = Object.values(filters).filter((value) => value !== '' && value !== false).length

  const countries = useMemo(
    () => [...new Set(CITIES.map((city) => city.country))].sort((a, b) => a.localeCompare(b)),
    [],
  )

  const companies = useMemo(() => {
    const counts = new Map<string, number>()
    for (const job of jobs) {
      if (!job.company) continue
      counts.set(job.company, (counts.get(job.company) ?? 0) + 1)
    }
    // A name a visitor knows comes first, then the busiest employers.
    return [...counts.entries()]
      .sort((a, b) => Number(isKnownEmployer(b[0])) - Number(isKnownEmployer(a[0])) || b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 16)
      .map(([name, count]) => ({ name, count }))
  }, [jobs])

  const remoteCount = useMemo(
    () => jobs.filter((job) => job.workArrangement === 'Remote').length,
    [jobs],
  )
  const salaryCount = useMemo(() => jobs.filter((job) => job.salary).length, [jobs])

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return CITIES.filter(
      (city) => city.name.toLowerCase().includes(q) || city.country.toLowerCase().includes(q),
    )
      .sort((a, b) => b.companies - a.companies)
      .slice(0, 6)
  }, [query])

  const cityCompanies = useMemo(
    () => new Map(CITIES.map((city) => [city.id, city.companies])),
    [],
  )

  // The link stays public. Clicking it without an account opens the account
  // card, and the role is kept for the trip through sign-up.
  const applyFrom = (job: Job) => {
    savePendingJob(job)
    setAskJob(job)
    setAskOpen(true)
  }

  return (
    <div className="jobs-page">
      <TopBar
        query={query}
        onQueryChange={setQuery}
        suggestions={suggestions}
        cityCompanies={cityCompanies}
        onPickCity={(id) => {
          const city = CITIES.find((entry) => entry.id === id)
          if (city) setQuery(city.name)
        }}
        openRoles={total}
      />

      <main className="jobs-main">
        <section className="jobs-hero" aria-labelledby="jobs-hook">
          <div className="jobs-hero-copy">
            <p className="jobs-eyebrow">
              <span className="dot" />
              Live roles worldwide
            </p>
            <h1 className="jobs-hook" id="jobs-hook">
              Green job opportunities from around the world.
            </h1>
            <p className="jobs-lead">
              Well-known employers come first, then remote roles. Every card shows the company, the
              city and the salary when the employer publishes it. Open the apply link with a free
              account.
            </p>

            <div className="jobs-stats">
              <div className="jobs-stat">
                <strong className="is-green">{formatNumber(total)}</strong>
                <span>open roles</span>
              </div>
              <div className="jobs-stat">
                <strong>{formatNumber(remoteCount)}</strong>
                <span>remote in list</span>
              </div>
              <div className="jobs-stat">
                <strong>{formatNumber(salaryCount)}</strong>
                <span>show a salary</span>
              </div>
            </div>
          </div>

          <aside className="jobs-cta">
            <span className="jobs-cta-icon" aria-hidden="true">
              <LockIcon />
            </span>
            <h2 className="jobs-cta-title">Apply links are free.</h2>
            <p className="jobs-cta-text">
              One account opens every application link and the company details behind it.
            </p>
            <button
              type="button"
              className="jobs-cta-primary"
              onClick={() => {
                setAskJob(null)
                setAskOpen(true)
              }}
            >
              Unlock apply links
              <ArrowIcon />
            </button>
            <button type="button" className="jobs-cta-map" onClick={() => navigate('/home')}>
              <GlobeIcon />
              Open the map
            </button>
            <p className="jobs-cta-note">Free to join · No card · Cancel any time</p>
          </aside>
        </section>

        {companies.length > 0 && (
          <section className="jobs-companies" aria-label="Companies hiring now">
            <div className="jobs-companies-head">
              <h2 className="jobs-companies-title">Companies hiring now</h2>
              <span className="jobs-companies-hint">Moving right · hover to pause</span>
            </div>
            <div className="company-marquee">
              <div className="company-track">
                {[...companies, ...companies].map((company, index) => (
                  <div className="company-card" key={`${company.name}-${index}`} aria-hidden={index >= companies.length}>
                    <CompanyLogo name={company.name} />
                    <span className="company-copy">
                      <span className="company-name">{company.name}</span>
                      <span className="company-meta">
                        {formatNumber(company.count)} {company.count === 1 ? 'open role' : 'open roles'}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="jobs-board" aria-labelledby="jobs-board-title">
          <div className="jobs-board-head">
            <div>
              <h2 className="jobs-board-title" id="jobs-board-title">
                Open roles
              </h2>
              <p className="jobs-board-sub">
                {loading
                  ? 'Loading roles'
                  : `${formatNumber(jobs.length)} of ${formatNumber(total)} roles · well-known employers first`}
              </p>
            </div>
            <div className="jobs-board-actions">
              <button type="button" className="jobs-map-btn" onClick={() => navigate('/home')}>
                <GlobeIcon />
                Map
              </button>
            </div>
          </div>

          {error && (
            <p className="jobs-state is-error" role="alert">
              {error}
            </p>
          )}

          {loading && jobs.length === 0 && (
            <p className="jobs-state">
              <span className="spinner" /> Loading roles
            </p>
          )}

          {!loading && !error && jobs.length === 0 && (
            <p className="jobs-state">No roles match this search. Clear the search to see more.</p>
          )}

          <div className="jobs-list">
            {jobs.slice(0, shown).map((job) => {
              const place = [job.city, job.country].filter(Boolean).join(', ')
              return (
                <article className="job-row" key={job.id}>
                  <div className="job-row-main">
                    <div className="job-row-head">
                      <h3 className="job-row-title">{job.title}</h3>
                      {job.hiringNow && (
                        <span className="job-row-now">
                          <span className="dot" />
                          Hiring now
                        </span>
                      )}
                    </div>
                    <p className="job-row-company">{job.company}</p>

                    <p className="job-row-location">
                      <PinIcon />
                      <span>{place || 'Location not published'}</span>
                    </p>

                    <div className="job-row-tags">
                      {job.workArrangement && (
                        <span className={job.workArrangement === 'Remote' ? 'tag accent' : 'tag'}>
                          {job.workArrangement}
                        </span>
                      )}
                      {job.employmentType && <span className="tag">{job.employmentType}</span>}
                      {job.seniority && <span className="tag">{job.seniority}</span>}
                      {job.role && <span className="tag">{job.role}</span>}
                    </div>

                    <dl className="job-row-facts">
                      <div>
                        <dt>Salary</dt>
                        <dd>{job.salary ?? 'Not disclosed'}</dd>
                      </div>
                      <div>
                        <dt>Posted</dt>
                        <dd>{relativePosted(job.postedDaysAgo)}</dd>
                      </div>
                    </dl>
                  </div>

                  <div className="job-row-action">
                    {session ? (
                      <a className="job-row-apply" href={job.url} target="_blank" rel="noreferrer">
                        Apply now
                        <ArrowIcon />
                      </a>
                    ) : (
                      <button
                        type="button"
                        className="job-row-apply is-ask"
                        onClick={() => applyFrom(job)}
                        aria-label={`Apply to ${job.title}. An account unlocks the link.`}
                      >
                        Apply now
                        <ArrowIcon />
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>

          {jobs.length > shown && (
            <div className="jobs-more">
              <button type="button" className="jobs-more-btn" onClick={() => setShown((count) => count + 60)}>
                Show more roles
              </button>
              <span className="jobs-more-hint">
                {formatNumber(jobs.length - shown)} more below
              </span>
            </div>
          )}

          <p className="jobs-note">
            {source === 'database'
              ? 'Live roles from the Jobora database and the public job boards of well-known employers. A role can close at any time.'
              : 'Demonstration roles — the Jobora database is not connected.'}
          </p>
        </section>
      </main>

      {/* The filters stay in reach at the bottom of the list. */}
      <div className="jobs-filter-dock" ref={dockRef}>
        {filterOpen && (
          <ListFilterCard
            filters={filters}
            countries={countries}
            resultCount={jobs.length}
            onChange={patchFilters}
            onReset={() => setFilters(EMPTY_FILTERS)}
            onClose={() => setFilterOpen(false)}
          />
        )}
        <button
          type="button"
          className={`jobs-filter-fab${activeFilters > 0 ? ' is-active' : ''}`}
          aria-expanded={filterOpen}
          aria-controls="jobs-filter-card"
          onClick={() => setFilterOpen((open) => !open)}
        >
          <FilterIcon />
          Filters
          {activeFilters > 0 && <span className="jobs-filter-fab-count">{activeFilters}</span>}
        </button>
      </div>

      {askOpen && <AuthPrompt job={askJob} onClose={() => setAskOpen(false)} />}
    </div>
  )
}
