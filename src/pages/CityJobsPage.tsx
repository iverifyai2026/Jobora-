import { useEffect, useState } from 'react'
import { Globe, SearchX, TriangleAlert } from 'lucide-react'
import {
  ApplyAction,
  Button,
  EmptyState,
  JobCard,
  JobListSkeleton,
  StaggerGroup,
  StaggerItem,
} from '../components/ui'
import type { Job } from '../data/jobs'
import { useAuth } from '../lib/auth'
import {
  cityBounds,
  cityEyebrow,
  cityHeading,
  cityIntro,
  cityMetaDescription,
  cityMetaTitle,
  isCityJob,
  otherCityPages,
} from '../lib/cityPages'
import type { CityPage } from '../lib/cityPages'
import { EMPTY_FILTERS } from '../lib/filters'
import { jobRepository } from '../lib/jobsRepository'
import { useRouter } from '../lib/router'
import { applyMeta } from '../lib/seo'
import { SITE_ORIGIN } from '../lib/seoPages'

/**
 * /jobs/london and the other city pages. The roles come from the same read API
 * the map uses, so the page and the map agree. Only roles pinned in this city
 * are kept: the box around the city can also hold a nearby town.
 */
export default function CityJobsPage({ city }: { city: CityPage }) {
  const { navigate } = useRouter()
  const { session } = useAuth()
  const [jobs, setJobs] = useState<Job[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const unlocked = Boolean(session)

  useEffect(() => {
    const controller = new AbortController()
    let cancelled = false
    setJobs([])
    setState('loading')

    jobRepository
      .query({ bounds: cityBounds(city), zoom: 12 }, EMPTY_FILTERS, controller.signal)
      .then((page) => {
        if (cancelled) return
        const rows = page.jobs.filter((job) => isCityJob(city, job.city))
        setJobs(rows)
        setState('ready')
        // The title and the description carry the count once it is known.
        applyMeta({
          title: cityMetaTitle(city, rows.length),
          description: cityMetaDescription(city, rows.length),
          canonical: `${SITE_ORIGIN}${city.path}`,
          robots: 'index, follow',
        })
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        console.error('[jobora] city jobs failed', reason)
        setState('error')
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [city])

  const intro = cityIntro(city, state === 'ready' ? jobs.length : null)
  const others = otherCityPages(city, 12)

  return (
    <div className="site-page">
      <div className="site-page-inner">
        <a className="brand site-page-brand" href="/home" aria-label="Jobora home">
          <span className="brand-mark" aria-hidden="true">
            <Globe size={18} strokeWidth={1.7} />
          </span>
          <span className="brand-name">jobora</span>
        </a>

        <p className="site-page-eyebrow">{cityEyebrow(city)}</p>
        <h1 className="site-page-title">{cityHeading(city)}</h1>
        <p className="site-page-intro">{intro}</p>

        {state === 'loading' && (
          <div role="status">
            <span className="sr-only">Loading the roles in {city.name}…</span>
            <JobListSkeleton count={3} />
          </div>
        )}

        {state === 'error' && (
          <EmptyState tone="error" icon={<TriangleAlert size={20} />}>
            Could not load the roles in {city.name} now. Open the map to try again.
          </EmptyState>
        )}

        {state === 'ready' && jobs.length === 0 && (
          <EmptyState icon={<SearchX size={20} />}>
            No role with a map pin here right now. The job list has roles with and without a pin.
          </EmptyState>
        )}

        {jobs.length > 0 && (
          <StaggerGroup as="section" className="city-page-jobs" aria-label={`Open roles in ${city.name}`}>
            {jobs.map((job, index) => (
              <StaggerItem key={job.id} index={index}>
                <JobCard
                  headingLevel={2}
                  job={job}
                  action={
                    <ApplyAction job={job} unlocked={unlocked} onRequireAuth={() => navigate('/signup')} />
                  }
                />
              </StaggerItem>
            ))}
          </StaggerGroup>
        )}

        <Button variant="primary" className="site-page-cta" onClick={() => navigate('/home')}>
          See {city.name} on the map
        </Button>

        <nav className="site-page-cities" aria-label="Jobs in other cities">
          <h2>Jobs in other cities</h2>
          <ul>
            {others.map((other) => (
              <li key={other.slug}>
                <a href={other.path} onClick={(event) => { event.preventDefault(); navigate(other.path) }}>
                  Jobs in {other.name}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <footer className="site-page-foot">
          <button type="button" onClick={() => navigate('/lists')}>
            Job list
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => navigate('/blog')}>
            Blog
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => navigate('/privacy')}>
            Privacy policy
          </button>
        </footer>
      </div>
    </div>
  )
}
