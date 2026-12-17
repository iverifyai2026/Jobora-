import { useEffect, useState } from 'react'
import { SearchX, TriangleAlert } from 'lucide-react'
import {
  ApplyAction,
  BrandMark,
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
  FILTER_PAGE_ROLES,
  filterPageHeading,
  filterPageIntro,
  filterPageMetaDescription,
  filterPageMetaTitle,
  otherFilterPages,
  relatedFilterTitle,
} from '../lib/filterPages'
import type { FilterPage } from '../lib/filterPages'
import { EMPTY_FILTERS } from '../lib/filters'
import { jobRepository } from '../lib/jobsRepository'
import { isEnglishListing } from '../lib/language'
import { useRouter } from '../lib/router'
import { applyMeta } from '../lib/seo'
import { SITE_ORIGIN } from '../lib/seoPages'

/**
 * /jobs/category/engineering, /jobs/work-type/remote, /jobs/country/... and the
 * other filter pages. The roles come from the same read API the job list uses,
 * so the page and the list agree.
 */
export default function FilterJobsPage({ page }: { page: FilterPage }) {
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
      .list({ ...EMPTY_FILTERS, ...page.filter }, controller.signal)
      .then((result) => {
        if (cancelled) return
        const rows = result.jobs.filter(isEnglishListing).slice(0, FILTER_PAGE_ROLES)
        setJobs(rows)
        setState('ready')
        // The title and the description carry the count once it is known.
        applyMeta({
          title: filterPageMetaTitle(page, rows.length),
          description: filterPageMetaDescription(page, rows.length),
          canonical: `${SITE_ORIGIN}${page.path}`,
          robots: 'index, follow',
        })
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        console.error('[jobora] filter jobs failed', reason)
        setState('error')
      })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [page])

  const intro = filterPageIntro(page, state === 'ready' ? jobs.length : null)
  const others = otherFilterPages(page)

  return (
    <div className="site-page">
      <div className="site-page-inner">
        <a className="brand site-page-brand" href="/home" aria-label="Jobora home">
          <span className="brand-mark" aria-hidden="true">
            <BrandMark />
          </span>
          <span className="brand-name">jobora</span>
        </a>

        <p className="site-page-eyebrow">{page.eyebrow}</p>
        <h1 className="site-page-title">{filterPageHeading(page)}</h1>
        <p className="site-page-intro">{intro}</p>

        {state === 'loading' && (
          <div role="status">
            <span className="sr-only">Loading {page.linkLabel}…</span>
            <JobListSkeleton count={3} />
          </div>
        )}

        {state === 'error' && (
          <EmptyState tone="error" icon={<TriangleAlert size={20} />}>
            Could not load {page.linkLabel} now. Open the job list to try again.
          </EmptyState>
        )}

        {state === 'ready' && jobs.length === 0 && (
          <EmptyState icon={<SearchX size={20} />}>
            No open role for this choice right now. Open the job list to see every role.
          </EmptyState>
        )}

        {jobs.length > 0 && (
          <StaggerGroup as="section" className="city-page-jobs" aria-label={page.linkLabel}>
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
          Open the job map
        </Button>

        <nav className="site-page-cities" aria-label={relatedFilterTitle(page)}>
          <h2>{relatedFilterTitle(page)}</h2>
          <ul>
            {others.map((other) => (
              <li key={other.path}>
                <a
                  href={other.path}
                  onClick={(event) => {
                    event.preventDefault()
                    navigate(other.path)
                  }}
                >
                  {other.linkLabel}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <footer className="site-page-foot">
          <button type="button" onClick={() => navigate('/')}>
            All jobs
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => navigate('/lists')}>
            Job list
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => navigate('/blog')}>
            Blog
          </button>
        </footer>
      </div>
    </div>
  )
}
