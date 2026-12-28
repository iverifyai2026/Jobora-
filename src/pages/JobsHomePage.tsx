import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import type { RefObject } from 'react'
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  ChevronDown,
  Globe,
  Lock,
  MapPin,
  Plus,
  Search,
  SearchX,
  SlidersHorizontal,
  Star,
  TriangleAlert,
  X,
} from 'lucide-react'
import AccountMenu from '../components/AccountMenu'
import AdsterraBanner, { ADS_ENABLED, ADSTERRA_300X250_CODE, ADSTERRA_320X50_CODE } from '../components/AdsterraBanner'
import AuthPrompt from '../components/AuthPrompt'
import FaqSection from '../components/FaqSection'
import JobsBrowseCard from '../components/JobsBrowseCard'
import ListFilterCard from '../components/ListFilterCard'
import SiteFooter from '../components/SiteFooter'
import SiteMenu from '../components/SiteMenu'
import SponsoredAd from '../components/SponsoredAd'
import {
  ApplyAction,
  BrandMark,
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
import { useDayNightTheme } from '../lib/theme'
import { DEFAULT_CTA, DEFAULT_FOOTER_LINKS, DEFAULT_HERO, getFooterLinks, getHomepageCta, getHomepageHero } from '../lib/siteContent'
import type { FooterLink, HomepageCta, HomepageHero } from '../lib/siteContent'

const KNOWN_EMPLOYERS = new Set(WELL_KNOWN_EMPLOYERS.map((name) => name.toLowerCase()))

function isKnownEmployer(name: string): boolean {
  return KNOWN_EMPLOYERS.has(name.toLowerCase())
}

type SortKey = 'newest' | 'remote' | 'salary'

const SORT_OPTIONS: { key: SortKey; label: string }[] = [
  { key: 'newest', label: 'Newest first' },
  { key: 'remote', label: 'Remote first' },
  { key: 'salary', label: 'Salary first' },
]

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
 * A number that counts up from 0 to its real value when the page opens. It
 * follows the visitor's reduced-motion setting: then it shows the real value
 * at once. A later change, such as a filter, counts from the shown value.
 */
function useCountUp(target: number, duration = 1600): number {
  const [value, setValue] = useState(0)
  const shownRef = useRef(0)
  const startedRef = useRef(false)

  useEffect(() => {
    if (target <= 0) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      shownRef.current = target
      startedRef.current = true
      setValue(target)
      return
    }
    const from = startedRef.current ? shownRef.current : 0
    if (from === target) {
      startedRef.current = true
      return
    }
    const start = performance.now()
    let frame = 0
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      const next = Math.round(from + (target - from) * eased)
      shownRef.current = next
      setValue(next)
      if (progress < 1) {
        frame = requestAnimationFrame(tick)
      } else {
        shownRef.current = target
        startedRef.current = true
      }
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [target, duration])

  return value
}

function CountUp({ value }: { value: number }) {
  return <>{formatNumber(useCountUp(value))}</>
}

function scrollToLatest(ref: RefObject<HTMLElement>) {
  if (!ref.current) return
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  ref.current.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
}

/**
 * The first page. The job list comes first: the hero search, quick filters and
 * featured employers, then the latest roles. The map lives behind its button.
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
  const searchRef = useRef<HTMLDivElement>(null)
  const sortRef = useRef<HTMLDivElement>(null)
  const latestRef = useRef<HTMLElement>(null)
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
  const [hero, setHero] = useState<HomepageHero>(DEFAULT_HERO)
  const [cta, setCta] = useState<HomepageCta>(DEFAULT_CTA)
  const [footerLinks, setFooterLinks] = useState<FooterLink[]>(DEFAULT_FOOTER_LINKS)
  // Follow the visitor's local clock: light during the day, dark at night.
  const theme = useDayNightTheme()
  const darkMode = theme === 'dark'
  const [recentOnly, setRecentOnly] = useState(false)
  const [sort, setSort] = useState<SortKey>('newest')
  const [sortOpen, setSortOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [savedIds, setSavedIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem('jobora.saved-jobs')
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set()
    } catch {
      return new Set()
    }
  })
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => {
    try {
      const raw = localStorage.getItem('jobora.hidden-jobs')
      return raw ? new Set(JSON.parse(raw) as string[]) : new Set()
    } catch {
      return new Set()
    }
  })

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

  // Keep saved and hidden jobs across reloads.
  useEffect(() => {
    try {
      localStorage.setItem('jobora.saved-jobs', JSON.stringify([...savedIds]))
    } catch {
      // Ignore storage errors.
    }
  }, [savedIds])

  useEffect(() => {
    try {
      localStorage.setItem('jobora.hidden-jobs', JSON.stringify([...hiddenIds]))
    } catch {
      // Ignore storage errors.
    }
  }, [hiddenIds])

  // A tap outside the search bar closes its suggestions.
  useEffect(() => {
    if (!searchOpen) return
    function onPointerDown(event: MouseEvent) {
      if (!searchRef.current?.contains(event.target as Node)) setSearchOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [searchOpen])

  // A tap outside the sort pill closes its menu.
  useEffect(() => {
    if (!sortOpen) return
    function onPointerDown(event: MouseEvent) {
      if (!sortRef.current?.contains(event.target as Node)) setSortOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setSortOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [sortOpen])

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

  // How many filters are on, for the badge on the Filters pill.
  const activeFilters =
    Object.values(filters).filter((value) => value !== '' && value !== false).length +
    (recentOnly ? 1 : 0)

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

  const toggleSaved = (job: Job) => {
    setSavedIds((prev) => {
      const next = new Set(prev)
      if (next.has(job.id)) next.delete(job.id)
      else next.add(job.id)
      return next
    })
  }

  const hideJob = (job: Job) => {
    setHiddenIds((prev) => new Set(prev).add(job.id))
  }

  const openCompany = (name: string) => {
    setFilters(EMPTY_FILTERS)
    setRecentOnly(false)
    setNear(null)
    setNearState('idle')
    setNearError(null)
    setQuery(name)
    setSearchOpen(false)
    setShown(10)
    window.requestAnimationFrame(() => scrollToLatest(latestRef))
  }

  const heroParts = useMemo(() => {
    const words = hero.hook.trim().split(/\s+/).filter(Boolean)
    if (words.length <= 1) return { lead: words.join(' '), accent: '' }
    const accent = words.pop() ?? ''
    return { lead: words.join(' '), accent }
  }, [hero.hook])

  const sortLabel = SORT_OPTIONS.find((option) => option.key === sort)?.label ?? 'Newest first'

  // Quick filters and sorting happen on the loaded page, so each tap is fast.
  const sortedJobs = useMemo(() => {
    let list = recentOnly
      ? jobs.filter((job) => job.postedDaysAgo !== null && job.postedDaysAgo <= 1)
      : jobs
    if (hiddenIds.size > 0) list = list.filter((job) => !hiddenIds.has(job.id))
    const next = [...list]
    if (sort === 'newest') {
      next.sort((a, b) => (a.postedDaysAgo ?? 999) - (b.postedDaysAgo ?? 999) || a.title.localeCompare(b.title))
    } else if (sort === 'remote') {
      next.sort(
        (a, b) =>
          Number(b.workArrangement === 'Remote') - Number(a.workArrangement === 'Remote') ||
          (a.postedDaysAgo ?? 999) - (b.postedDaysAgo ?? 999),
      )
    } else {
      next.sort(
        (a, b) =>
          Number(Boolean(b.salary)) - Number(Boolean(a.salary)) ||
          (a.postedDaysAgo ?? 999) - (b.postedDaysAgo ?? 999),
      )
    }
    return next
  }, [jobs, recentOnly, sort, hiddenIds])

  // The sponsored card sits after the third visible role, or at the end when
  // the list is shorter. A new filter set reloads it into a fresh slot.
  const visibleJobs = sortedJobs.slice(0, shown)
  const adAfter = Math.min(3, visibleJobs.length)
  const adReloadKey = JSON.stringify([query.trim(), filters, near, recentOnly, sort])

  return (
    <div className={`jobs-page home-v2${darkMode ? ' is-dark' : ''}`}>
      <header className="home-header">
        <div className="home-header-inner">
          <a className="home-brand" href="/" aria-label="Jobora home">
            <span className="brand-mark home-brand-mark" aria-hidden="true">
              <BrandMark />
            </span>
            <span className="home-brand-name">jobora</span>
          </a>
          <div className="home-header-actions">
            <AccountMenu minimal />
            <SiteMenu withLabel />
          </div>
        </div>
      </header>

      <main className="jobs-main home-main">
        <section className="home-hero" aria-labelledby="jobs-hook">
          {hero.eyebrow && (
            <p className="home-eyebrow">
              <span className="dot" />
              {hero.eyebrow}
            </p>
          )}
          <h1 className="home-hero-title" id="jobs-hook">
            {heroParts.lead}{' '}
            {heroParts.accent && <em>{heroParts.accent}</em>}
          </h1>
          {hero.lead && <p className="home-hero-lead">{hero.lead}</p>}

          <p className="home-stats">
            <strong><CountUp value={total} /></strong> open jobs in <strong><CountUp value={countries.length} /></strong> countries
          </p>

          <div className="home-search-wrap" ref={searchRef}>
            <form
              className="home-search"
              role="search"
              onSubmit={(event) => {
                event.preventDefault()
                if (suggestions[0] && query.trim()) setQuery(suggestions[0].name)
                setSearchOpen(false)
                setShown(10)
                window.requestAnimationFrame(() => scrollToLatest(latestRef))
              }}
            >
              <Search size={21} className="home-search-icon" aria-hidden="true" />
              <input
                type="search"
                value={query}
                placeholder="Role, company or city"
                aria-label="Search jobs by role, company or city"
                onChange={(event) => {
                  setQuery(event.target.value)
                  setSearchOpen(true)
                }}
                onFocus={() => setSearchOpen(true)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setSearchOpen(false)
                }}
              />
              {query && (
                <button
                  type="button"
                  className="home-search-clear"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                >
                  <X size={16} aria-hidden="true" />
                </button>
              )}
              <button type="submit" className="home-search-go" aria-label="Search jobs">
                <ArrowRight size={21} aria-hidden="true" />
              </button>
            </form>

            {searchOpen && query.trim().length > 0 && suggestions.length > 0 && (
              <ul className="suggestions">
                {suggestions.map((city) => (
                  <li key={city.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setQuery(city.name)
                        setSearchOpen(false)
                        setShown(10)
                        window.requestAnimationFrame(() => scrollToLatest(latestRef))
                      }}
                    >
                      <span className="suggestion-dot" style={{ background: city.accent }} />
                      <span className="suggestion-city">{city.name}</span>
                      <span className="suggestion-country">{city.country}</span>
                      <span className="suggestion-count">
                        {formatNumber(cityCompanies.get(city.id) ?? 0)} companies
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <button
            type="button"
            className={`home-near-btn${near ? ' is-on' : ''}`}
            aria-pressed={Boolean(near)}
            disabled={nearState === 'locating'}
            onClick={() => {
              setShown(10)
              toggleNearMe()
            }}
          >
            <MapPin size={18} aria-hidden="true" />
            {nearState === 'locating' ? 'Finding your location' : 'Jobs near me'}
          </button>

          <div className="home-quick-filters">
            <div className="home-filter-anchor" ref={dockRef}>
              <button
                type="button"
                className="home-pill home-pill-dark"
                aria-expanded={filterOpen}
                aria-controls="jobs-filter-card"
                onClick={() => setFilterOpen((open) => !open)}
              >
                <SlidersHorizontal size={16} aria-hidden="true" />
                Filters
                {activeFilters > 0 && <span className="home-pill-count">{activeFilters}</span>}
              </button>
              {filterOpen && (
                <div className="home-filter-pop">
                  <ListFilterCard
                    filters={filters}
                    countries={countries}
                    resultCount={jobs.length}
                    onChange={patchFilters}
                    onReset={() => setFilters(EMPTY_FILTERS)}
                    onClose={() => setFilterOpen(false)}
                    nearActive={Boolean(near)}
                    nearBusy={nearState === 'locating'}
                    onToggleNear={toggleNearMe}
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              className={`home-pill${filters.workType === 'Remote' ? ' is-on' : ''}`}
              aria-pressed={filters.workType === 'Remote'}
              onClick={() => {
                setShown(10)
                patchFilters({ workType: filters.workType === 'Remote' ? '' : 'Remote' })
              }}
            >
              Remote
            </button>

            <button
              type="button"
              className={`home-pill${recentOnly ? ' is-on' : ''}`}
              aria-pressed={recentOnly}
              onClick={() => {
                setShown(10)
                setRecentOnly((value) => !value)
              }}
            >
              Last 24h
            </button>

          </div>

          {near && (
            <div className="jobs-near home-near-row">
              <span className="jobs-near-note">
                {loading
                  ? `Finding jobs within ${NEAR_ME_RADIUS_KM} km of you`
                  : nearFallback && nearestKm !== null
                    ? `No jobs within ${NEAR_ME_RADIUS_KM} km of you · showing the nearest jobs. Closest is ${formatNumber(Math.round(nearestKm))} km away.`
                    : `${formatNumber(jobs.length)} ${jobs.length === 1 ? 'job' : 'jobs'} within ${NEAR_ME_RADIUS_KM} km of you`}
              </span>
            </div>
          )}
          {nearState === 'error' && nearError && (
            <div className="jobs-near home-near-row">
              <span className="jobs-near-error" role="alert">
                {nearError}
              </span>
            </div>
          )}
        </section>

        {companies.length > 0 && (
          <section className="home-featured" aria-labelledby="home-featured-title">
            <div className="home-featured-head">
              <h2 className="home-featured-title" id="home-featured-title">
                <Star size={17} fill="currentColor" aria-hidden="true" />
                Opportunities from your dream companies
              </h2>
              <a
                className="home-list-company"
                href="mailto:jobora2026@gmail.com?subject=List%20my%20company%20on%20Jobora"
              >
                <Plus size={15} aria-hidden="true" />
                List your company here
              </a>
            </div>
            <div className="home-featured-track">
              {[...companies, ...companies].map((company, index) => (
                <button
                  type="button"
                  className="home-feature-card"
                  key={`${company.name}-${index}`}
                  onClick={() => openCompany(company.name)}
                  aria-label={`See open roles at ${company.name}`}
                  aria-hidden={index >= companies.length}
                >
                  <CompanyLogo name={company.name} size="md" />
                  <span className="home-feature-copy">
                    <span className="home-feature-name">{company.name}</span>
                    <span className="home-feature-desc">
                      {formatNumber(company.count)} {company.count === 1 ? 'open role' : 'open roles'}
                    </span>
                  </span>
                  <span className="home-feature-visit">
                    Visit <ArrowUpRight size={14} aria-hidden="true" />
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="jobs-cta ui-card home-cta" aria-labelledby="home-cta-title">
          <span className="jobs-cta-icon" aria-hidden="true">
            <Lock size={17} />
          </span>
          <h2 className="jobs-cta-title" id="home-cta-title">{cta.title}</h2>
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
        </section>

        {ADS_ENABLED && ADSTERRA_320X50_CODE && (
          <AdsterraBanner
            code={ADSTERRA_320X50_CODE}
            width={320}
            height={50}
            reloadKey={adReloadKey}
            className="jobs-marquee-ad"
          />
        )}

        <section className="jobs-board home-latest" aria-labelledby="jobs-board-title" ref={latestRef}>
          <div className="home-latest-head">
            <h2 className="home-latest-title" id="jobs-board-title">
              Latest jobs
            </h2>
            <div className="home-latest-actions">
              <button
                type="button"
                className="home-pill home-pill-sm"
                onClick={() => navigate('/signup')}
                title="Get job alerts by email"
              >
                <Bell size={15} aria-hidden="true" />
                Job alert
              </button>
              <div className="home-sort-wrap" ref={sortRef}>
                <button
                  type="button"
                  className="home-pill home-pill-sm home-sort-btn"
                  aria-haspopup="menu"
                  aria-expanded={sortOpen}
                  onClick={() => setSortOpen((open) => !open)}
                >
                  {sortLabel}
                  <ChevronDown size={15} aria-hidden="true" />
                </button>
                {sortOpen && (
                  <div className="home-sort-menu" role="menu">
                    {SORT_OPTIONS.map((option) => (
                      <button
                        key={option.key}
                        type="button"
                        role="menuitemradio"
                        aria-checked={sort === option.key}
                        className={`home-sort-item${sort === option.key ? ' is-selected' : ''}`}
                        onClick={() => {
                          setSort(option.key)
                          setSortOpen(false)
                          setShown(10)
                        }}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          <p className="jobs-board-sub sr-only">
            {loading
              ? 'Loading roles'
              : `${formatNumber(sortedJobs.length)} of ${formatNumber(total)} roles · ${near ? (nearFallback ? 'nearest jobs to you' : `within ${NEAR_ME_RADIUS_KM} km of you, nearest first`) : 'well-known employers first'}`}
          </p>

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

          {!loading && !error && sortedJobs.length === 0 && (
            <EmptyState icon={<SearchX size={20} />}>
              {near
                ? nearFallback
                  ? 'No jobs with a location were found. Turn off Jobs near me to see every role.'
                  : `No jobs within ${NEAR_ME_RADIUS_KM} km of you. Turn off Jobs near me to see every role.`
                : 'No roles match this search. Clear the search to see more.'}
            </EmptyState>
          )}

          <StaggerGroup className="jobs-list home-jobs-list">
            {visibleJobs.map((job, index) => (
              <Fragment key={job.id}>
                <StaggerItem index={index}>
                  <JobCard
                    variant="home"
                    job={job}
                    saved={savedIds.has(job.id)}
                    onToggleSave={toggleSaved}
                    onHide={hideJob}
                    action={<ApplyAction job={job} unlocked={Boolean(session)} onRequireAuth={applyFrom} compact />}
                  />
                </StaggerItem>
                {index === adAfter - 1 && <SponsoredAd reloadKey={adReloadKey} />}
              </Fragment>
            ))}
          </StaggerGroup>

          {!error && <JobsBrowseCard jobs={browseJobs.length > 0 ? browseJobs : jobs} />}

          {jobs.length > shown && (
            <>
              <div className="jobs-teaser ui-card">more remote and fresh jobs to browse</div>
              <div className="jobs-more">
                <Button onClick={() => setShown((count) => count + 60)}>more jobs</Button>
                <span className="jobs-more-hint">{formatNumber(sortedJobs.length - shown)} more below</span>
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

      {askOpen && <AuthPrompt job={askJob} dark={darkMode} onClose={() => setAskOpen(false)} />}
    </div>
  )
}
