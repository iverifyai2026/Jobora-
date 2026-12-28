import { useEffect, useState } from 'react'
import { ArrowUpRight, Lock, TriangleAlert } from 'lucide-react'
import SiteFooter from '../components/SiteFooter'
import SiteHeader from '../components/SiteHeader'
import { Button, EmptyState, JobCard, JobListSkeleton } from '../components/ui'
import type { Job } from '../data/jobs'
import { useAuth } from '../lib/auth'
import { relativePosted } from '../lib/filters'
import { jobPath } from '../lib/jobPath'
import { savePendingJob } from '../lib/pendingJob'
import { useRouter } from '../lib/router'
import { applyMeta } from '../lib/seo'
import { SITE_ORIGIN } from '../lib/seoPages'
import NotFoundPage from './NotFoundPage'

type State = 'loading' | 'ready' | 'expired' | 'missing' | 'error'

function placeOf(job: Job): string {
  return [job.city, job.country].filter(Boolean).join(', ')
}

function jobDescription(job: Job): string {
  const place = placeOf(job)
  const text = `${job.title} at ${job.company}${place ? ` in ${place}` : ''}.${
    job.salary ? ` Salary ${job.salary}.` : ''
  } See the role on Jobora and apply.`
  return text.length > 155 ? `${text.slice(0, 152).trimEnd()}…` : text
}

function SimilarJobs({ jobs, currentId }: { jobs: Job[] | null; currentId?: string }) {
  const shown = (jobs ?? []).filter((job) => job.id !== currentId).slice(0, 6)
  return (
    <section className="job-similar" aria-labelledby="similar-jobs-title">
      <h2 className="job-similar-title" id="similar-jobs-title">
        Similar jobs
      </h2>
      {jobs === null ? (
        <div role="status">
          <span className="sr-only">Loading similar jobs</span>
          <JobListSkeleton count={3} />
        </div>
      ) : shown.length === 0 ? (
        <p className="site-page-intro">Open the job list to see every open role.</p>
      ) : (
        <div className="job-similar-grid">
          {shown.map((job) => (
            <JobCard key={job.id} compact job={job} />
          ))}
        </div>
      )}
    </section>
  )
}

async function fetchSimilar(job: Job | null): Promise<Job[]> {
  try {
    const params = new URLSearchParams({ list: 'true', limit: '8' })
    if (job?.role) params.set('role', job.role)
    const response = await fetch(`/api/jobs?${params.toString()}`, {
      headers: { accept: 'application/json' },
    })
    if (!response.ok) return []
    const data = (await response.json()) as { jobs?: Job[] }
    const rows = Array.isArray(data.jobs) ? data.jobs : []
    const filtered = rows.filter((entry) => entry.id !== job?.id)
    if (filtered.length > 0 && job?.role) return filtered.slice(0, 6)
    const general = await fetch('/api/jobs?list=true&limit=8', {
      headers: { accept: 'application/json' },
    })
    if (!general.ok) return filtered.slice(0, 6)
    const more = (await general.json()) as { jobs?: Job[] }
    const seen = new Set(filtered.map((entry) => entry.id))
    const merged = [...filtered]
    for (const entry of Array.isArray(more.jobs) ? more.jobs : []) {
      if (entry.id === job?.id || seen.has(entry.id)) continue
      seen.add(entry.id)
      merged.push(entry)
      if (merged.length >= 6) break
    }
    return merged.slice(0, 6)
  } catch {
    return []
  }
}

/** /job/<id>: one job, or "This job is no longer available" with similar jobs. */
export default function JobPage({ id }: { id: string }) {
  const { navigate } = useRouter()
  const { session } = useAuth()
  const unlocked = Boolean(session)
  const [state, setState] = useState<State>(id ? 'loading' : 'missing')
  const [job, setJob] = useState<Job | null>(null)
  const [similar, setSimilar] = useState<Job[] | null>(null)

  useEffect(() => {
    if (!id) {
      setState('missing')
      return
    }
    let cancelled = false
    setState('loading')
    setJob(null)
    setSimilar(null)

    const run = async () => {
      try {
        const response = await fetch(`/api/job?id=${encodeURIComponent(id)}`, {
          headers: { accept: 'application/json' },
        })
        if (cancelled) return
        if (response.status === 200) {
          const data = (await response.json()) as { job?: Job }
          const found = data.job
          if (!found) {
            setState('missing')
            return
          }
          setJob(found)
          setState('ready')
          applyMeta({
            title: `${found.title} at ${found.company}${placeOf(found) ? ` in ${placeOf(found)}` : ''} | Jobora`,
            description: jobDescription(found),
            canonical: `${SITE_ORIGIN}${jobPath(found.id)}`,
            robots: 'index, follow',
          })
          const rows = await fetchSimilar(found)
          if (!cancelled) setSimilar(rows)
          return
        }
        if (response.status === 410) {
          setState('expired')
          applyMeta({
            title: 'This job is no longer available | Jobora',
            description:
              'This job has closed or was removed by the employer. See similar open jobs on Jobora.',
            canonical: null,
            robots: 'noindex, follow',
          })
          const rows = await fetchSimilar(null)
          if (!cancelled) setSimilar(rows)
          return
        }
        if (response.status === 404) {
          setState('missing')
          return
        }
        setState('error')
      } catch (reason) {
        if (cancelled) return
        console.error('[jobora] job page failed', reason)
        setState('error')
      }
    }

    void run()
    return () => {
      cancelled = true
    }
  }, [id])

  if (state === 'missing') return <NotFoundPage />

  if (state === 'loading') {
    return (
      <div className="site-page job-page">
        <SiteHeader />
        <div className="site-page-inner">
          <section className="site-hero ui-card" role="status">
            <span className="sr-only">Loading the job…</span>
            <JobListSkeleton count={2} />
          </section>
        </div>
      </div>
    )
  }

  if (state === 'error') {
    return (
      <div className="site-page job-page">
        <SiteHeader />
        <div className="site-page-inner">
          <section className="site-hero ui-card">
            <EmptyState tone="error" icon={<TriangleAlert size={20} />} title="Could not load this job.">
              Check your connection and reload the page, or open the job list for open roles.
            </EmptyState>
            <div className="job-apply-row">
              <Button variant="primary" size="md" onClick={() => navigate('/')}>
                Open the job list
              </Button>
            </div>
          </section>
          <SiteFooter />
        </div>
      </div>
    )
  }

  if (state === 'expired') {
    return (
      <div className="site-page job-page">
        <SiteHeader />
        <div className="site-page-inner">
          <section className="site-hero ui-card">
            <p className="site-page-eyebrow">Job closed</p>
            <h1 className="site-page-title">This job is no longer available</h1>
            <p className="site-page-intro">
              This job has closed or was removed by the employer. Look at the similar jobs below,
              or open the job list to see what is open now.
            </p>
            <div className="job-apply-row">
              <Button variant="primary" size="md" onClick={() => navigate('/')}>
                Go to the job list
              </Button>
              <Button variant="secondary" size="md" onClick={() => navigate('/home')}>
                Open the job map
              </Button>
            </div>
          </section>

          <SimilarJobs jobs={similar} />
          <SiteFooter />
        </div>
      </div>
    )
  }

  if (!job) return <NotFoundPage />

  const place = placeOf(job)
  const facts = [
    { label: 'Company', value: job.company },
    { label: 'Location', value: place || 'Location not published' },
    { label: 'Salary', value: job.salary ?? 'Not disclosed' },
    { label: 'Work type', value: job.workArrangement ?? 'Not published' },
    { label: 'Employment', value: job.employmentType ?? 'Not published' },
    { label: 'Posted', value: relativePosted(job.postedDaysAgo) },
  ]

  return (
    <div className="site-page job-page">
      <SiteHeader />
      <div className="site-page-inner">
        <section className="site-hero ui-card">
          <p className="site-page-eyebrow">{job.company}</p>
          <h1 className="site-page-title">{job.title}</h1>
          <p className="site-page-intro">
            {[place, job.workArrangement, job.salary].filter(Boolean).join(' · ') ||
              'Location not published'}
          </p>
        </section>

        <section className="job-facts" aria-label="Job details">
          {facts.map((fact) => (
            <div className="job-fact" key={fact.label}>
              <span className="job-fact-label">{fact.label}</span>
              <strong className="job-fact-value">{fact.value}</strong>
            </div>
          ))}
        </section>

        <div className="job-apply-row">
          {job.url ? (
            unlocked ? (
              <Button
                variant="primary"
                size="lg"
                href={job.url}
                target="_blank"
                rel="noreferrer"
                iconAfter={<ArrowUpRight size={16} aria-hidden="true" />}
              >
                Apply now
              </Button>
            ) : (
              <Button
                variant="primary"
                size="lg"
                icon={<Lock size={15} aria-hidden="true" />}
                onClick={() => {
                  savePendingJob(job)
                  navigate('/signup')
                }}
              >
                Create free account to apply
              </Button>
            )
          ) : (
            <p className="site-page-intro">The employer did not publish an apply link for this role.</p>
          )}
          <Button variant="secondary" size="lg" onClick={() => navigate('/')}>
            Open the job list
          </Button>
        </div>

        <SimilarJobs jobs={similar} currentId={job.id} />
        <SiteFooter />
      </div>
    </div>
  )
}
