import type { CSSProperties } from 'react'
import type { Job } from '../data/jobs'
import { formatNumber, relativePosted } from '../lib/filters'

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

function LockIcon() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
      <rect x="5" y="11" width="14" height="9" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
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

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  )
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
        {loading && <p className="job-list-state"><span className="spinner" /> Loading roles</p>}

        {!loading && error && <p className="job-list-state is-error">{error}</p>}

        {!loading && !error && jobs.length === 0 && (
          <p className="job-list-state">No roles match these filters. Clear a filter to see more.</p>
        )}

        {jobs.map((job) => {
          const place = [job.city, job.country].filter(Boolean).join(', ')
          const unmappedJob = job.locationSource === 'unresolved'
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

                <p className={`job-row-location ${unmappedJob ? 'is-unmapped' : ''}`}>
                  <PinIcon />
                  <span>{place || 'Location not published'}</span>
                  {unmappedJob && <span className="job-row-unmapped">No map pin</span>}
                </p>

                <div className="job-row-tags">
                  {job.employmentType && <span className="tag accent">{job.employmentType}</span>}
                  {job.workArrangement && <span className="tag">{job.workArrangement}</span>}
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
                {unlocked ? (
                  <a className="job-row-apply" href={job.url} target="_blank" rel="noreferrer">
                    Apply now
                    <ArrowIcon />
                  </a>
                ) : (
                  <button
                    type="button"
                    className="job-row-lock"
                    onClick={() => onRequireAuth(job)}
                    aria-label={`Unlock the apply link for ${job.title}`}
                  >
                    <LockIcon />
                    Unlock to apply
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>

      {!unlocked && jobs.length > 0 && (
        <footer className="job-list-foot">
          <span className="job-list-foot-text">Sign up free to unlock every apply link.</span>
          <button type="button" className="city-jobs-foot-cta" onClick={() => onRequireAuth(jobs[0])}>
            Unlock to apply
            <ArrowIcon />
          </button>
        </footer>
      )}
    </section>
  )
}
