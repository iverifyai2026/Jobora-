import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { ChevronRight } from 'lucide-react'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import { Button, JobCard, JobListSkeleton } from '../components/ui'
import type { Job } from '../data/jobs'
import { applyMeta } from '../lib/seo'
import { useRouter } from '../lib/router'

/**
 * The 404 page for the browser. The Worker sends the same page with status
 * 404 and noindex for a direct load. It has a search box, latest jobs and
 * links home.
 */
export default function NotFoundPage() {
  const { navigate } = useRouter()
  const [query, setQuery] = useState('')
  const [jobs, setJobs] = useState<Job[] | null>(null)

  useEffect(() => {
    applyMeta({
      title: 'Page not found | Jobora',
      description:
        'This page does not exist. Search open jobs or open the Jobora job list to find your next role.',
      canonical: null,
      robots: 'noindex, follow',
    })

    let cancelled = false
    fetch('/api/jobs?list=true&limit=6', { headers: { accept: 'application/json' } })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: unknown) => {
        if (cancelled) return
        const rows = (data as { jobs?: Job[] } | null)?.jobs
        setJobs(Array.isArray(rows) ? rows.slice(0, 6) : [])
      })
      .catch(() => {
        if (!cancelled) setJobs([])
      })
    return () => {
      cancelled = true
    }
  }, [])

  const onSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const text = query.trim()
    navigate(text ? `/?q=${encodeURIComponent(text)}` : '/')
  }

  return (
    <div className="site-page not-found-page">
      <SiteHeader />
      <div className="site-page-inner">
        <section className="site-hero ui-card">
          <p className="site-page-eyebrow">404 · Page not found</p>
          <h1 className="site-page-title">This page does not exist.</h1>
          <p className="site-page-intro">
            The address may be old, or the page may have moved. Search open jobs or open the job
            list to see what is open now.
          </p>

          <form className="not-found-search" role="search" onSubmit={onSearch}>
            <input
              type="search"
              name="q"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Role, company or city"
              aria-label="Search jobs"
            />
            <Button variant="primary" size="md" type="submit">
              Search jobs
            </Button>
          </form>

          <div className="job-apply-row">
            <Button variant="secondary" size="md" onClick={() => navigate('/')}>
              Go to the job list
            </Button>
            <Button variant="secondary" size="md" onClick={() => navigate('/home')}>
              Open the job map
            </Button>
          </div>
        </section>

        <section className="job-similar" aria-labelledby="not-found-latest-title">
          <h2 className="job-similar-title" id="not-found-latest-title">
            Latest jobs
          </h2>
          {jobs === null ? (
            <div role="status">
              <span className="sr-only">Loading the latest jobs</span>
              <JobListSkeleton count={3} />
            </div>
          ) : jobs.length === 0 ? (
            <p className="site-page-intro">Open the job list to see every open role.</p>
          ) : (
            <div className="job-similar-grid">
              {jobs.map((job) => (
                <JobCard key={job.id} compact job={job} />
              ))}
            </div>
          )}
          <div className="job-apply-row">
            <Button variant="ghost" size="md" icon={<ChevronRight size={15} aria-hidden="true" />} onClick={() => navigate('/lists')}>
              Browse the full job list
            </Button>
          </div>
        </section>

        <SiteFooter />
      </div>
    </div>
  )
}
