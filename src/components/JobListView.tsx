import type { CSSProperties } from 'react'
import { ArrowUpRight, FilterX, TriangleAlert } from 'lucide-react'
import type { Job } from '../data/jobs'
import { useEffect, useState } from 'react'
import { useRouter } from '../lib/router'
import { formatNumber } from '../lib/filters'
import { ApplyAction, Button, EmptyState, JobCard, JobListSkeleton, StaggerGroup, StaggerItem } from './ui'

type Props = {
  jobs: Job[]
  loading: boolean
  error: string | null
  /** Every role that matches the filters, including roles outside the list. */
  total: number
  /** Matches with no coordinates, which the globe cannot draw. */
  unmapped: number
  /** Apply links need an account. */
  unlocked: boolean
  onRequireAuth: (job: Job) => void
  style?: CSSProperties
}

/**
 * The globe's second view: the newest roles as a list that scrolls under the
 * fixed filter card. It shows every match, so a role with no coordinates — a
 * job the globe cannot pin — still reaches the visitor. The apply control is
 * locked until the visitor has an account, exactly like the city list.
 */
export default function JobListView({
  jobs,
  loading,
  error,
  total,
  unmapped,
  unlocked,
  onRequireAuth,
  style,
}: Props) {
  const { navigate } = useRouter()
  const [shown, setShown] = useState(10)
  useEffect(() => {
    setShown(10)
  }, [jobs])

  return (
    <section id="job-list-view" className="job-list-view" style={style} aria-label="Open roles as a list">
      <header className="job-list-head">
        <div className="job-list-heading">
          <h2 className="job-list-title">Open roles</h2>
          <p className="job-list-sub">
            {formatNumber(jobs.length)} of {formatNumber(total)} {total === 1 ? 'role' : 'roles'} · newest first
            {unmapped > 0 && <> · {formatNumber(unmapped)} without a map pin</>}
          </p>
        </div>
      </header>

      <div className="job-list-scroll">
        {loading && jobs.length === 0 && (
          <div role="status">
            <span className="sr-only">Loading roles</span>
            <JobListSkeleton count={5} />
          </div>
        )}

        {!loading && error && (
          <EmptyState tone="error" icon={<TriangleAlert size={20} />}>
            {error}
          </EmptyState>
        )}

        {!loading && !error && jobs.length === 0 && (
          <EmptyState icon={<FilterX size={20} />}>
            No roles match these filters. Clear a filter to see more.
          </EmptyState>
        )}

        {jobs.length > 0 && (
          <>
            <StaggerGroup className="job-list-grid">
              {jobs.slice(0, shown).map((job, index) => (
                <StaggerItem key={job.id} index={index}>
                  <JobCard
                    job={job}
                    action={<ApplyAction job={job} unlocked={unlocked} onRequireAuth={onRequireAuth} />}
                  />
                </StaggerItem>
              ))}
            </StaggerGroup>

            {jobs.length > shown && (
              <>
                <div className="job-list-teaser ui-card">
                  more remote and fresh jobs to browse
                </div>
                <div className="jobs-more">
                  <Button onClick={() => setShown((count) => count + 10)}>more jobs</Button>
                  <span className="jobs-more-hint">
                    {formatNumber(jobs.length - shown)} more below
                  </span>
                </div>
                <footer className="site-page-foot">
                  <button type="button" onClick={() => navigate('/blog')}>
                    Blog
                  </button>
                  <span aria-hidden="true">·</span>
                  <button type="button" onClick={() => navigate('/privacy')}>
                    Privacy policy
                  </button>
                  <span aria-hidden="true">·</span>
                  <a href="mailto:jobora2026@gmail.com">jobora2026@gmail.com</a>
                </footer>
              </>
            )}
          </>
        )}
      </div>

      {!unlocked && jobs.length > 0 && (
        <footer className="job-list-foot">
          <span className="job-list-foot-text">Sign up free to unlock every apply link.</span>
          <Button
            variant="primary"
            iconAfter={<ArrowUpRight size={15} aria-hidden="true" />}
            onClick={() => onRequireAuth(jobs[0])}
          >
            Unlock to apply
          </Button>
        </footer>
      )}
    </section>
  )
}
