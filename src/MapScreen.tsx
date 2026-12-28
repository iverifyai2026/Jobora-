import { useEffect, useMemo, useRef, useState } from 'react'
import { Globe, List, TriangleAlert } from 'lucide-react'
import AdsterraBanner, { ADS_ENABLED, ADSTERRA_300X250_CODE } from './components/AdsterraBanner'
import CityJobsPanel from './components/CityJobsPanel'
import FilterBar from './components/FilterBar'
import JobListView from './components/JobListView'
import JobPreview from './components/JobPreview'
import MapView from './components/MapView'
import TopBar from './components/TopBar'
import { CITIES } from './data/cities'
import type { Job } from './data/jobs'
import {
  ACCELERATOR_OPTIONS,
  EMPLOYMENT_TYPE_OPTIONS,
  INDUSTRY_OPTIONS,
  ROLE_OPTIONS,
  WORK_TYPE_OPTIONS,
  YC_OPTIONS,
} from './data/jobs'
import { useAuth } from './lib/auth'
import { EMPTY_FILTERS, filtersFromSearch, formatNumber } from './lib/filters'
import type { Filters } from './lib/filters'
import { groupHasJob } from './lib/cityCards'
import { isEnglishListing } from './lib/language'
import type { CityGroup } from './lib/cityCards'
import { JOB_LIST_LIMIT, jobRepository } from './lib/jobsRepository'
import type { JobPage, JobViewport } from './lib/jobsRepository'
import { readPendingJob, savePendingJob } from './lib/pendingJob'
import { useRouter } from './lib/router'
import { useDayNightTheme } from './lib/theme'

type Focus = { lat: number; lng: number; zoom: number; nonce: number }

/** The map ad shows once in a browser session; this marks that it was shown. */
const MAP_AD_SESSION_KEY = 'jobora:map-ad-seen'

export default function MapScreen() {
  const theme = useDayNightTheme()
  const { session } = useAuth()
  const { navigate, search, path } = useRouter()
  // A career link from the dashboard opens the map already filtered.
  const [filters, setFilters] = useState<Filters>(() => filtersFromSearch(search))
  // The map opens on the busiest region (Europe, as in MapView), so the first
  // query can run before the basemap finishes loading and already returns the
  // jobs and city cards of that place.
  const [viewport, setViewport] = useState<JobViewport | null>({
    bounds: { west: -54, south: 20, east: 72, north: 74 },
    zoom: 3,
  })
  const [page, setPage] = useState<JobPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selectedJob, setSelectedJob] = useState<Job | null>(null)
  const [openCity, setOpenCity] = useState<CityGroup | null>(null)
  const [focus, setFocus] = useState<Focus | null>(null)
  // The list view replaces the globe, and /lists is its own page, so the view
  // survives a reload and a shared link. The filter card stays above it, and
  // the list reaches roles that have no coordinates for the globe to draw.
  const listOpen = path === '/lists'
  const [listPage, setListPage] = useState<JobPage | null>(null)
  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState<string | null>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  // Distance from the top of the stage to the bottom of the filter card: the
  // toggle and the list start below the card, wherever it wraps.
  const [barBottom, setBarBottom] = useState(76)
  // The map ad docks under the map, so it never sits over a pin or a control.
  // It stays closed for the rest of the session once it was shown.
  const [mapAdOpen, setMapAdOpen] = useState(() => {
    if (!ADS_ENABLED) return false
    if (typeof window !== 'undefined' && window.innerHeight <= 560) return false
    try {
      return sessionStorage.getItem(MAP_AD_SESSION_KEY) !== '1'
    } catch {
      return true
    }
  })

  useEffect(() => {
    if (!mapAdOpen || listOpen) return
    try {
      sessionStorage.setItem(MAP_AD_SESSION_KEY, '1')
    } catch {
      // Storage is off: the ad shows on this page view only.
    }
  }, [mapAdOpen, listOpen])

  useEffect(() => {
    if (!viewport) return
    const controller = new AbortController()
    let cancelled = false
    setLoading(true)

    jobRepository
      .query(viewport, filters, controller.signal)
      .then((result) => {
        if (cancelled) return
        setPage(result)
        setError(null)
        setLoading(false)
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        console.error('[jobora] job query failed', reason)
        setError('Could not load jobs for this area. Retry by moving the map.')
        setLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [viewport, filters])

  // The list asks for the newest matches anywhere, with or without
  // coordinates. It runs only while the list is open, so the globe never pays
  // for it.
  useEffect(() => {
    if (!listOpen) return
    const controller = new AbortController()
    let cancelled = false
    setListLoading(true)
    setListError(null)
    setListPage(null)

    jobRepository
      .list(filters, controller.signal)
      .then((result) => {
        if (cancelled) return
        setListPage(result)
        setListLoading(false)
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        console.error('[jobora] job list failed', reason)
        setListError('Could not load the list. Try again in a moment.')
        setListLoading(false)
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [listOpen, filters])

  // The filter card wraps to more rows on a narrow screen or with a long filter
  // name, so its height is measured instead of assumed. The toggle and the list
  // start below it wherever it ends.
  useEffect(() => {
    const stage = stageRef.current
    const bar = stage?.querySelector<HTMLElement>('.filterbar')
    if (!stage || !bar) return
    const measure = () => {
      const offset = bar.getBoundingClientRect().bottom - stage.getBoundingClientRect().top
      setBarBottom(Math.max(0, Math.round(offset + 10)))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    window.addEventListener('resize', measure)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [])

  // A visitor who signed up from a job sees that same job open again, with its
  // company details and application link now unlocked.
  useEffect(() => {
    if (!session) return
    const pending = readPendingJob()
    if (pending) setSelectedJob(pending.job)
  }, [session])

  // The map speaks English: listings written in another script stay out of it.
  const jobs = useMemo(() => (page?.jobs ?? []).filter(isEnglishListing), [page])
  const listJobs = useMemo(() => (listPage?.jobs ?? []).filter(isEnglishListing), [listPage])

  // The badge says how many roles the list holds: the loaded rows, or the
  // filters' match count capped at the list size while the list is closed.
  const listCount = listPage ? listJobs.length : Math.min(page?.total ?? 0, JOB_LIST_LIMIT)

  const citiesInView = useMemo(() => new Set(jobs.map((job) => job.cityId)).size, [jobs])
  const companiesInView = useMemo(() => new Set(jobs.map((job) => job.company)).size, [jobs])
  const hiringNowCount = useMemo(() => jobs.filter((job) => job.hiringNow).length, [jobs])

  // The jobs behind the open card, city or country, in the same order the map
  // groups them.
  const cityJobs = useMemo(
    () => (openCity ? jobs.filter((job) => groupHasJob(job, openCity)) : []),
    [jobs, openCity],
  )

  const companiesByCity = useMemo(() => {
    const map = new Map<string, number>()
    for (const job of jobs) map.set(job.cityId, (map.get(job.cityId) ?? 0) + 1)
    return map
  }, [jobs])

  const countries = useMemo(
    () => [...new Set(CITIES.map((city) => city.country))].sort((a, b) => a.localeCompare(b)),
    [],
  )

  const suggestions = useMemo(() => {
    const q = filters.q.trim().toLowerCase()
    if (!q) return []
    return CITIES.filter(
      (city) =>
        city.name.toLowerCase().includes(q) ||
        city.country.toLowerCase().includes(q) ||
        q.split(/\s+/).every((part) => `${city.name} ${city.country}`.toLowerCase().includes(part)),
    )
      .sort((a, b) => b.companies - a.companies)
      .slice(0, 6)
  }, [filters.q])

  const patchFilters = (patch: Partial<Filters>) => setFilters((prev) => ({ ...prev, ...patch }))
  const resetFilters = () => {
    setFilters(EMPTY_FILTERS)
    setSelectedJob(null)
  }

  // One control swaps the globe for the list and back. Both views read the same
  // filters, so the card above stays in place. The address changes with the
  // view, which gives each page its own indexable URL.
  const toggleList = () => {
    setOpenCity(null)
    setSelectedJob(null)
    navigate(listOpen ? '/home' : '/lists')
  }

  const goToCity = (id: string) => {
    const city = CITIES.find((entry) => entry.id === id)
    if (!city) return
    setFilters((prev) => ({ ...prev, q: city.name }))
    setFocus({ lat: city.lat, lng: city.lng, zoom: 8, nonce: Date.now() })
    setSelectedJob(null)
  }

  // Keep the chosen job, then ask for an account. Sign-up and sign-in both
  // return to it, so the visitor never searches for it twice.
  const requireAccount = (job: Job) => {
    savePendingJob(job)
    navigate('/signup')
  }

  const requireSignIn = (job: Job) => {
    savePendingJob(job)
    navigate('/login')
  }

  return (
    <div className="app">
      <TopBar
        query={filters.q}
        onQueryChange={(q) => patchFilters({ q })}
        suggestions={suggestions}
        cityCompanies={companiesByCity}
        onPickCity={goToCity}
        openRoles={jobs.length}
      />

      <div className="stage" ref={stageRef}>
        {/* The globe stays mounted, so returning to it keeps the same view. */}
        <div className={`map-under${listOpen ? ' is-hidden' : ''}`} aria-hidden={listOpen}>
        <MapView
          jobs={jobs}
          selectedJobId={selectedJob?.id ?? null}
          onSelectJob={setSelectedJob}
          onOpenCity={(city) => {
            setSelectedJob(null)
            setOpenCity(city)
          }}
          onViewportChange={setViewport}
          focus={focus}
          loading={loading}
          theme={theme}
        />
        </div>

        {/* The card sits over the map with no fill, so the map shows behind it. */}
        <FilterBar
          filters={filters}
          onChange={patchFilters}
          onReset={resetFilters}
          resultCount={jobs.length}
          cityCount={citiesInView}
          countries={countries}
          roleOptions={ROLE_OPTIONS}
          workTypeOptions={WORK_TYPE_OPTIONS}
          employmentTypeOptions={[...EMPLOYMENT_TYPE_OPTIONS]}
          ycOptions={YC_OPTIONS}
          acceleratorOptions={ACCELERATOR_OPTIONS}
          industryOptions={INDUSTRY_OPTIONS}
        />

        <button
          type="button"
          className={`list-toggle${listOpen ? ' is-open' : ''}`}
          style={{ top: barBottom }}
          onClick={toggleList}
          aria-expanded={listOpen}
          aria-controls="job-list-view"
          aria-label={
            listOpen
              ? 'Close the job list and show the globe'
              : `Open the job list with ${formatNumber(listCount)} roles`
          }
        >
          {listOpen ? <Globe size={15} aria-hidden="true" /> : <List size={15} aria-hidden="true" />}
          <span className="list-toggle-label">{listOpen ? 'Map view' : 'List view'}</span>
          {!listOpen && listCount > 0 && <span className="list-toggle-badge">{formatNumber(listCount)}</span>}
        </button>

        {listOpen && (
          <JobListView
            jobs={listJobs}
            loading={listLoading}
            error={listError}
            total={listPage?.total ?? page?.total ?? 0}
            unmapped={listPage?.unresolvedCount ?? page?.unresolvedCount ?? 0}
            unlocked={Boolean(session)}
            onRequireAuth={requireAccount}
            style={{ paddingTop: barBottom }}
          />
        )}

        <div className="data-note">
          <span className="data-dot" />
          {page?.source === 'database' ? (
            <>Live data from the Jobora database</>
          ) : (
            <>Demonstration data — connect the Jobora database for live roles</>
          )}
          <span className="data-note-extra">English listings only</span>
          {page && page.unresolvedCount > 0 && (
            <span className="data-note-extra">{formatNumber(page.unresolvedCount)} awaiting coordinates</span>
          )}
        </div>

        {error && (
          <div className="map-error" role="alert">
            <TriangleAlert size={15} aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="map-legend">
          <div className="legend-stat">
            <strong>{formatNumber(jobs.length)}</strong>
            <span>roles in view</span>
          </div>
          <span className="legend-divider" />
          <div className="legend-stat">
            <strong>{formatNumber(citiesInView)}</strong>
            <span>cities</span>
          </div>
          <span className="legend-divider" />
          <div className="legend-stat">
            <strong>{formatNumber(companiesInView)}</strong>
            <span>companies</span>
          </div>
          <span className="legend-divider" />
          <div className="legend-stat">
            <strong className="is-green">{formatNumber(hiringNowCount)}</strong>
            <span>hiring now</span>
          </div>
        </div>

        {openCity && (
          <CityJobsPanel
            city={openCity}
            jobs={cityJobs}
            onClose={() => setOpenCity(null)}
            unlocked={Boolean(session)}
            onRequireAuth={requireAccount}
          />
        )}

        {selectedJob && (
          <JobPreview
            key={selectedJob.id}
            job={selectedJob}
            onClose={() => setSelectedJob(null)}
            unlocked={Boolean(session)}
            onRequireAuth={requireAccount}
            onRequireSignIn={requireSignIn}
          />
        )}
      </div>

      {ADS_ENABLED && mapAdOpen && !listOpen && (
        <div className="map-ad-dock">
          <AdsterraBanner
            code={ADSTERRA_300X250_CODE}
            width={300}
            height={250}
            reloadKey="map"
            className="map-ad-card"
            onClose={() => setMapAdOpen(false)}
          />
        </div>
      )}
    </div>
  )
}
