import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowUpRight, Globe, Lock, MapPin, SearchX, SlidersHorizontal, TriangleAlert } from 'lucide-react'
import AdsterraBanner, { ADS_ENABLED, ADSTERRA_300X250_CODE, ADSTERRA_320X50_CODE } from '../components/AdsterraBanner'
import AuthPrompt from '../components/AuthPrompt'
import FaqSection from '../components/FaqSection'
import JobsBrowseCard from '../components/JobsBrowseCard'
import ListFilterCard from '../components/ListFilterCard'
import SiteFooter from '../components/SiteFooter'
import SponsoredAd from '../components/SponsoredAd'
import TopBar from '../components/TopBar'
import {
  ApplyAction,
  Button,
  CompanyLogo,
  EmptyState,
  JobCard,
  JobListSkeleton,
  StaggerGroup,
  StaggerItem,
} from '../components/ui'
import { CITIES } from '../data/cities'
import { WELL_KNOWN_EMPLOYERS, type Job } from '../data/jobs'
import { useAuth } from '../lib/auth'
import { EMPTY_FILTERS, filtersFromSearch, formatNumber, isFiltering, matchesJob } from '../lib/filters'
import type { Filters } from '../lib/filters'
import { fetchFeaturedJobs, jobRepository } from '../lib/jobsRepository'
import { isEnglishListing } from '../lib/language'
import { NEAR_ME_RADIUS_KM, distanceKm, getVisitorPosition, isNearJob, nearMeBounds } from '../lib/nearMe'
import type { NearPoint } from '../lib/nearMe'
import { savePendingJob } from '../lib/pendingJob'
import { useRouter } from '../lib/router'
import { DEFAULT_CTA, DEFAULT_FOOTER_LINKS, DEFAULT_HERO, getFooterLinks, getHomepageCta, getHomepageHero } from '../lib/siteContent'
import type { FooterLink, HomepageCta, HomepageHero } from '../lib/siteContent'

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

type Board = {
  jobs: Job[]
  total: number
  source: 'database' | 'demo'
  /** True when no role was inside the radius and the nearest roles are shown instead. */
  nearFallback?: boolean
  /** Distance to the closest role, in kilometres, when the fallback is on. */
  nearestKm?: number
}

/** The whole globe, used when the fallback search needs every pinned role. */
const WORLD_BOUNDS = { west: -180, south: -90, east: 180, north: 90 }
/** How many nearest roles the fallback keeps in the list. */
const NEAR_ME_FALLBACK_LIMIT = 60

function distanceTo(near: NearPoint, job: Job): number {
  return distanceKm(near, { lat: job.lat as number, lng: job.lng as number })
}

/**
 * Read the board for one filter set: the employer boards of well-known
 * companies, the remote roles, then the newest roles to fill the rest of the
 * list. A role that appears twice is shown once.
 */
async function loadBoard(
  base: Filters,
  signal: AbortSignal,
  near: NearPoint | null = null,
): Promise<Board> {
  // Near me reads the jobs pinned around the visitor instead of the remote
  // roles. The radius test then drops the corners of the box.
  if (near) {
    const [local, featured] = await Promise.all([
      jobRepository.query({ bounds: nearMeBounds(near), zoom: 10 }, base, signal),
      fetchFeaturedJobs(signal),
    ])
    const featuredMatched = featured.filter(
      (job) => matchesJob(job, base) && isEnglishListing(job) && job.lat !== null && job.lng !== null,
    )

    const merge = (localJobs: Job[], featuredJobs: Job[]): Job[] => {
      const featuredKeys = new Set(featuredJobs.map(roleKey))
      const seen = new Set<string>()
      const merged: Job[] = []
      for (const job of featuredJobs) {
        if (seen.has(job.id)) continue
        seen.add(job.id)
        merged.push(job)
      }
      for (const job of localJobs) {
        if (seen.has(job.id) || featuredKeys.has(roleKey(job))) continue
        seen.add(job.id)
        merged.push(job)
      }
      return merged
    }

    // The nearest role comes first, so the visitor sees the closest job even
    // when it is far away.
    const sortNearest = (list: Job[]) =>
      list.filter(isEnglishListing).sort((a, b) => distanceTo(near, a) - distanceTo(near, b))

    const nearJobs = sortNearest(
      merge(
        local.jobs.filter((job) => isNearJob(job, near)),
        featuredMatched.filter((job) => isNearJob(job, near)),
      ),
    )
    if (nearJobs.length > 0) {
      return { jobs: nearJobs, total: nearJobs.length, source: local.source }
    }

    // No role inside the radius. Widen the search to the whole world and keep
    // the roles closest to the visitor, however far away they are.
    const all = await jobRepository.query({ bounds: WORLD_BOUNDS, zoom: 2 }, base, signal)
    const nearest = sortNearest(merge(
      all.jobs.filter((job) => job.lat !== null && job.lng !== null),
      featuredMatched,
    ))
    // Keep the nearest roles; the rest wait behind the "more jobs" button.
    const jobs = nearest.slice(0, NEAR_ME_FALLBACK_LIMIT)
    return {
      jobs,
      total: nearest.length,
      source: all.source,
      nearFallback: jobs.length > 0,
      nearestKm: jobs.length > 0 ? distanceTo(near, jobs[0]) : undefined,
    }
  }

  const [remote, all, featured] = await Promise.all([
    // Remote roles come first, unless the visitor picked another work type.
    base.workType ? Promise.resolve(null) : jobRepository.list({ ...base, workType: 'Remote' }, signal),
    jobRepository.list(base, signal),
    fetchFeaturedJobs(signal),
  ])
  const featuredJobs = featured.filter((job) => matchesJob(job, base) && isEnglishListing(job))
  const featuredKeys = new Set(featuredJobs.map(roleKey))
  const seen = new Set<string>()
  const merged: Job[] = []

  for (const job of featuredJobs) {
    if (seen.has(job.id)) continue
    seen.add(job.id)
    merged.push(job)
  }
  for (const job of [...(remote?.jobs ?? []), ...all.jobs]) {
    if (seen.has(job.id) || featuredKeys.has(roleKey(job))) continue
    seen.add(job.id)
    merged.push(job)
  }

  return {
    jobs: merged.filter(isEnglishListing).sort(rank),
    total: all.total + featuredJobs.length,
    source: all.source,
  }
}

/**
 * The first page. The job list comes first: remote roles, then roles with a
 * salary, and every card shows its location. The map lives behind its button.
 */
export default function JobsHomePage() {
  const { session } = useAuth()
  const { navigate, search } = useRouter()
  // A browse link carries its filter in the address, so the filtered list can
  // be shared, opened in a new tab and read by a search engine.
  const [query, setQuery] = useState(() => filtersFromSearch(search).q)
  const [filters, setFilters] = useState<Filters>(() => ({ ...filtersFromSearch(search), q: '' }))
  const [filterOpen, setFilterOpen] = useState(false)
  const [near, setNear] = useState<NearPoint | null>(null)
  const [nearState, setNearState] = useState<'idle' | 'locating' | 'active' | 'error'>('idle')
  const [nearError, setNearError] = useState<string | null>(null)
  // Set when no role is inside the radius and the nearest roles are shown.
  const [nearFallback, setNearFallback] = useState(false)
  const [nearestKm, setNearestKm] = useState<number | null>(null)
  const dockRef = useRef<HTMLDivElement>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  // The unfiltered board feeds the counts in the browse card, so they hold
  // still while a filter is on.
  const [browseJobs, setBrowseJobs] = useState<Job[]>([])
  const browseJobsRef = useRef<Job[]>([])
  const [total, setTotal] = useState(0)
  const [source, setSource] = useState<'database' | 'demo'>('database')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [askJob, setAskJob] = useState<Job | null>(null)
  const [askOpen, setAskOpen] = useState(false)
  // The board draws 60 roles at a time. The rest wait for the button, so the
  // page stays quick however many roles the database holds.
  const [shown, setShown] = useState(10)
  const [cta, setCta] = useState<HomepageCta>(DEFAULT_CTA)
  const [hero, setHero] = useState<HomepageHero>(DEFAULT_HERO)
  const [footerLinks, setFooterLinks] = useState<FooterLink[]>(DEFAULT_FOOTER_LINKS)

  // A browse link changes the address, not the component. Read the address
  // again when it changes and apply its filter to the list.
  const lastSearchRef = useRef(search.toString())
  useEffect(() => {
    const key = search.toString()
    if (key === lastSearchRef.current) return
    lastSearchRef.current = key
    const next = filtersFromSearch(search)
    setQuery(next.q)
    setFilters({ ...next, q: '' })
  }, [search])

  // Three answers, one view: the employer boards of well-known companies, the
  // remote roles, then the newest roles to fill the rest of the list. A role
  // that appears twice is shown once.
  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false
    setLoading(true)

    const base = { ...filters, q: query.trim() }
    const filtered = isFiltering(base) || Boolean(near)

    // The browse card counts the full board. A filter in the address filters
    // the list, so read the unfiltered board once for the card and keep those
    // counts while the filter is on.
    if (filtered && browseJobsRef.current.length === 0) {
      loadBoard(EMPTY_FILTERS, controller.signal)
        .then((board) => {
          if (cancelled || board.jobs.length === 0) return
          browseJobsRef.current = board.jobs
          setBrowseJobs(board.jobs)
        })
        .catch(() => {})
    }

    loadBoard(base, controller.signal, near)
      .then((board) => {
        if (cancelled) return
        setJobs(board.jobs)
        if (!filtered) {
          browseJobsRef.current = board.jobs
          setBrowseJobs(board.jobs)
        }
        setShown(10)
        setTotal(board.total)
        setSource(board.source)
        setNearFallback(Boolean(board.nearFallback))
        setNearestKm(board.nearestKm ?? null)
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
  }, [query, filters, near])

  // A tap outside the card and its button closes the card.
  useEffect(() => {
    if (!filterOpen) return
    function onPointerDown(event: MouseEvent) {
      if (!dockRef.current?.contains(event.target as Node)) setFilterOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [filterOpen])

  useEffect(() => {
    let cancelled = false
    Promise.all([getHomepageCta(), getHomepageHero(), getFooterLinks()])
      .then(([nextCta, nextHero, nextLinks]) => {
        if (cancelled) return
        setCta(nextCta)
        setHero(nextHero)
        setFooterLinks(nextLinks)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const patchFilters = (patch: Partial<Filters>) => setFilters((prev) => ({ ...prev, ...patch }))

  // The button turns the near filter on and off. The browser asks the visitor
  // once, then the board keeps the roles inside the radius.
  const toggleNearMe = () => {
    if (near) {
      setNear(null)
      setNearState('idle')
      setNearError(null)
      return
    }
    if (nearState === 'locating') return
    setNearState('locating')
    setNearError(null)
    getVisitorPosition()
      .then((point) => {
        setNear(point)
        setNearState('active')
      })
      .catch((reason: unknown) => {
        setNearState('error')
        setNearError(
          reason instanceof Error ? reason.message : 'Could not find your location. Try again.',
        )
      })
  }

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

  // The sponsored card sits after the third visible role, or at the end when
  // the list is shorter. A new filter set reloads it into a fresh slot.
  const visibleJobs = jobs.slice(0, shown)
  const adAfter = Math.min(3, visibleJobs.length)
  const adReloadKey = JSON.stringify([query.trim(), filters, near])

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
              {hero.eyebrow}
            </p>
            <h1 className="jobs-hook" id="jobs-hook">
              {hero.hook}
            </h1>
            <p className="jobs-lead">{hero.lead}</p>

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

          <aside className="jobs-cta ui-card">
            <span className="jobs-cta-icon" aria-hidden="true">
              <Lock size={17} />
            </span>
            <h2 className="jobs-cta-title">{cta.title}</h2>
            <p className="jobs-cta-text">{cta.text}</p>
            <Button
              variant="primary"
              size="lg"
              block
              iconAfter={<ArrowUpRight size={16} aria-hidden="true" />}
              onClick={() => {
                setAskJob(null)
                setAskOpen(true)
              }}
            >
              {cta.buttonLabel}
            </Button>
            <Button
              variant="secondary"
              block
              className="jobs-cta-map"
              icon={<Globe size={16} aria-hidden="true" />}
              onClick={() => navigate('/home')}
            >
              Open the map
            </Button>
            <p className="jobs-cta-note">{cta.note}</p>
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
                    <CompanyLogo name={company.name} size="sm" />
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

        {ADS_ENABLED && ADSTERRA_320X50_CODE && (
          <AdsterraBanner
            code={ADSTERRA_320X50_CODE}
            width={320}
            height={50}
            reloadKey={adReloadKey}
            className="jobs-marquee-ad"
          />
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
                  : `${formatNumber(jobs.length)} of ${formatNumber(total)} roles · ${near ? (nearFallback ? 'nearest jobs to you' : `within ${NEAR_ME_RADIUS_KM} km of you, nearest first`) : 'well-known employers first'}`}
              </p>
            </div>
            <div className="jobs-board-actions">
              <Button variant="secondary" icon={<Globe size={15} aria-hidden="true" />} onClick={() => navigate('/home')}>
                Map
              </Button>
            </div>
          </div>

          <div className="jobs-near">
            <Button
              variant={near ? 'primary' : 'secondary'}
              size="sm"
              className="jobs-near-btn"
              aria-pressed={Boolean(near)}
              disabled={nearState === 'locating'}
              icon={<MapPin size={15} aria-hidden="true" />}
              onClick={toggleNearMe}
            >
              {nearState === 'locating' ? 'Finding your location' : 'Jobs near me'}
            </Button>
            {near && (
              <span className="jobs-near-note">
                {loading
                  ? `Finding jobs within ${NEAR_ME_RADIUS_KM} km of you`
                  : nearFallback && nearestKm !== null
                    ? `No jobs within ${NEAR_ME_RADIUS_KM} km of you · showing the nearest jobs. Closest is ${formatNumber(Math.round(nearestKm))} km away.`
                    : `${formatNumber(jobs.length)} ${jobs.length === 1 ? 'job' : 'jobs'} within ${NEAR_ME_RADIUS_KM} km of you`}
              </span>
            )}
            {nearState === 'error' && nearError && (
              <span className="jobs-near-error" role="alert">
                {nearError}
              </span>
            )}
          </div>

          {loading && jobs.length === 0 && (
            <div role="status">
              <span className="sr-only">Loading roles</span>
              <JobListSkeleton count={4} />
            </div>
          )}

          {!loading && error && (
            <EmptyState tone="error" icon={<TriangleAlert size={20} />}>
              {error}
            </EmptyState>
          )}

          {!loading && !error && jobs.length === 0 && (
            <EmptyState icon={<SearchX size={20} />}>
              {near
                ? nearFallback
                  ? 'No jobs with a location were found. Turn off Jobs near me to see every role.'
                  : `No jobs within ${NEAR_ME_RADIUS_KM} km of you. Turn off Jobs near me to see every role.`
                : 'No roles match this search. Clear the search to see more.'}
            </EmptyState>
          )}

          <StaggerGroup className="jobs-list">
            {visibleJobs.map((job, index) => (
              <Fragment key={job.id}>
                <StaggerItem index={index}>
                  <JobCard
                    job={job}
                    action={<ApplyAction job={job} unlocked={Boolean(session)} onRequireAuth={applyFrom} />}
                  />
                </StaggerItem>
                {index === adAfter - 1 && <SponsoredAd reloadKey={adReloadKey} />}
              </Fragment>
            ))}
          </StaggerGroup>

          {!error && (
            <JobsBrowseCard jobs={browseJobs.length > 0 ? browseJobs : jobs} />
          )}

          {jobs.length > shown && (
            <>
              <div className="jobs-teaser ui-card">
                more remote and fresh jobs to browse
              </div>
              <div className="jobs-more">
                <Button onClick={() => setShown((count) => count + 60)}>more jobs</Button>
                <span className="jobs-more-hint">
                  {formatNumber(jobs.length - shown)} more below
                </span>
              </div>
            </>
          )}

          <p className="jobs-note">
            {source === 'database'
              ? 'Live roles from the Jobora database and the public job boards of well-known employers. A role can close at any time.'
              : 'Demonstration roles — the Jobora database is not connected.'}
          </p>
        </section>

        {ADS_ENABLED && (
          <AdsterraBanner
            code={ADSTERRA_300X250_CODE}
            width={300}
            height={250}
            reloadKey={adReloadKey}
            className="jobs-list-ad"
          />
        )}

        <FaqSection />

        <SiteFooter links={footerLinks} />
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
        <Button
          variant="primary"
          size="lg"
          className={`jobs-filter-fab${activeFilters > 0 ? ' is-active' : ''}`}
          aria-expanded={filterOpen}
          aria-controls="jobs-filter-card"
          icon={<SlidersHorizontal size={16} aria-hidden="true" />}
          onClick={() => setFilterOpen((open) => !open)}
        >
          Filters
          {activeFilters > 0 && <span className="jobs-filter-fab-count">{activeFilters}</span>}
        </Button>
      </div>

      {askOpen && <AuthPrompt job={askJob} onClose={() => setAskOpen(false)} />}
    </div>
  )
}
