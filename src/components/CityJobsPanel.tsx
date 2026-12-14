import { useEffect, useMemo } from 'react'
import type { Job } from '../data/jobs'
import type { CityGroup } from '../lib/cityCards'
import { formatNumber, relativePosted } from '../lib/filters'

type Props = {
  city: CityGroup
  jobs: Job[]
  onClose: () => void
  /** Apply links and contact emails need an account. */
  unlocked: boolean
  onRequireAuth: (job: Job) => void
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

/**
 * The jobs of one city, opened from its card on the map. Every role shows its
 * public facts. The apply link and the contact email stay blurred until the
 * visitor has an account, so the list is useful before sign-up and complete
 * after it.
 */
export default function CityJobsPanel({ city, jobs, onClose, unlocked, onRequireAuth }: Props) {
  const ordered = useMemo(
    () =>
      [...jobs].sort(
        (a, b) =>
          Number(b.hiringNow) - Number(a.hiringNow) ||
          (a.postedDaysAgo ?? 999) - (b.postedDaysAgo ?? 999) ||
          a.title.localeCompare(b.title),
      ),
    [jobs],
  )

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [onClose])

  return (
    <div className="city-jobs-overlay" onClick={onClose}>
      <section
        className="city-jobs"
        role="dialog"
        aria-modal="true"
        aria-label={`Jobs in ${city.name}`}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="city-jobs-head">
          <img className="city-jobs-photo" src={city.photo} alt="" width={44} height={44} />
          <div className="city-jobs-heading">
            <h2 className="city-jobs-title">{city.name}</h2>
            <p className="city-jobs-sub">
              {/* A country card already names the country, so it is not
                  repeated here. */}
              {city.name === city.country ? '' : `${city.country} · `}
              {formatNumber(ordered.length)} {ordered.length === 1 ? 'open role' : 'open roles'}
            </p>
          </div>
          <button type="button" className="preview-close" onClick={onClose} aria-label="Close job list">
            ×
          </button>
        </header>

        <div className="city-jobs-list">
          {ordered.length === 0 && (
            <p className="city-jobs-empty">No roles in this city match the current filters.</p>
          )}

          {ordered.map((job) => (
            <article className="city-job" key={job.id}>
              <div className="city-job-head">
                <div className="city-job-heading">
                  <h3 className="city-job-title">{job.title}</h3>
                  <p className="city-job-company">{job.company}</p>
                </div>
                {job.hiringNow && (
                  <span className="city-job-now">
                    <span className="dot" />
                    Hiring now
                  </span>
                )}
              </div>

              <div className="city-job-tags">
                {job.employmentType && <span className="tag accent">{job.employmentType}</span>}
                {job.workArrangement && <span className="tag">{job.workArrangement}</span>}
                {job.seniority && <span className="tag">{job.seniority}</span>}
                {job.role && <span className="tag">{job.role}</span>}
              </div>

              <dl className="city-job-facts">
                <div>
                  <dt>Salary</dt>
                  <dd>{job.salary ?? 'Not disclosed'}</dd>
                </div>
                <div>
                  <dt>Posted</dt>
                  <dd>{relativePosted(job.postedDaysAgo)}</dd>
                </div>
              </dl>

              {unlocked ? (
                <div className="city-job-open">
                  <a className="city-job-apply" href={job.url} target="_blank" rel="noreferrer">
                    Apply now
                    <ArrowIcon />
                  </a>
                  <p className="city-job-email">
                    <span>Contact</span>
                    {job.contactEmail ?? 'Not published'}
                  </p>
                </div>
              ) : (
                <button
                  type="button"
                  className="city-job-locked"
                  onClick={() => onRequireAuth(job)}
                  aria-label={`Unlock the apply link and contact email for ${job.title}`}
                >
                  <span className="city-job-secret">
                    <span className="city-job-secret-label">Apply link</span>
                    <span className="city-job-secret-value">https://jobs.example.com/apply/••••••</span>
                  </span>
                  <span className="city-job-secret">
                    <span className="city-job-secret-label">Contact email</span>
                    <span className="city-job-secret-value">careers@••••••.com</span>
                  </span>
                  <span className="city-job-unlock">
                    <LockIcon />
                    Unlock to apply
                  </span>
                </button>
              )}
            </article>
          ))}
        </div>

        {!unlocked && ordered.length > 0 && (
          <footer className="city-jobs-foot">
            <span className="city-jobs-foot-text">Sign up free to unlock every apply link and contact email.</span>
            <button type="button" className="city-jobs-foot-cta" onClick={() => onRequireAuth(ordered[0])}>
              Unlock to apply
              <ArrowIcon />
            </button>
          </footer>
        )}
      </section>
    </div>
  )
}
