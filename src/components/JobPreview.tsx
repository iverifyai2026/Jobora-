import type { Job } from '../data/jobs'
import { relativePosted } from '../lib/filters'

type Props = {
  job: Job
  onClose: () => void
  /** Company details and the application link need an account. */
  unlocked: boolean
  onRequireAuth: (job: Job) => void
}

function companyColor(name: string): string {
  let hue = 0
  for (let i = 0; i < name.length; i += 1) {
    hue = (hue * 31 + name.charCodeAt(i)) % 360
  }
  return `hsl(${hue} 32% 26%)`
}

export default function JobPreview({ job, onClose, unlocked, onRequireAuth }: Props) {
  return (
    <aside className="job-preview" aria-label={`${job.title} at ${job.company}`}>
      <div className="preview-head">
        <span className="preview-logo" style={{ background: companyColor(job.company) }}>
          {job.company.charAt(0)}
        </span>
        <div className="preview-heading">
          <h2 className="preview-title">{job.title}</h2>
          <p className="preview-company">{job.company}</p>
        </div>
        <button type="button" className="preview-close" onClick={onClose} aria-label="Close job preview">
          ×
        </button>
      </div>

      <p className="preview-location">
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11Z" />
          <circle cx="12" cy="10" r="2.5" />
        </svg>
        {[job.city, job.country].filter(Boolean).join(', ')}
      </p>

      <div className="preview-tags">
        {job.employmentType && <span className="tag accent">{job.employmentType}</span>}
        {job.workArrangement && <span className="tag">{job.workArrangement}</span>}
        {job.seniority && <span className="tag">{job.seniority}</span>}
        {job.industry && <span className="tag">{job.industry}</span>}
      </div>

      <dl className="preview-facts">
        <div>
          <dt>Salary</dt>
          <dd>{job.salary ?? 'Not disclosed'}</dd>
        </div>
        <div>
          <dt>Posted</dt>
          <dd>{relativePosted(job.postedDaysAgo)}</dd>
        </div>
        <div>
          <dt>Role</dt>
          <dd>{job.role ?? '—'}</dd>
        </div>
      </dl>

      {job.hiringNow && (
        <p className="preview-hiring">
          <span className="dot" />
          Actively hiring
        </p>
      )}

      {unlocked ? (
        <a className="preview-cta" href={job.url} target="_blank" rel="noreferrer">
          View full job
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M7 17 17 7M9 7h8v8" />
          </svg>
        </a>
      ) : (
        <div className="preview-lock">
          <p className="preview-lock-head">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
            Company details are locked
          </p>
          <p className="preview-lock-text">
            Create a free Jobora account to unlock the company information and the direct application link for this
            role.
          </p>
          <button type="button" className="preview-cta" onClick={() => onRequireAuth(job)}>
            Unlock this job
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M7 17 17 7M9 7h8v8" />
            </svg>
          </button>
          <p className="preview-lock-alt">
            Already a member?{' '}
            <button type="button" className="link-btn" onClick={() => onRequireAuth(job)}>
              Sign in to unlock
            </button>
          </p>
        </div>
      )}

      {job.locationSource === 'unresolved' && (
        <p className="preview-note">This listing has no coordinates yet, so it is not pinned on the map.</p>
      )}
      {job.source === 'demo' && (
        <p className="preview-note">Demonstration listing — the Jobora database is not connected.</p>
      )}
      <p className="preview-id">Listing {job.id}</p>
    </aside>
  )
}
