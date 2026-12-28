import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUpRight, Banknote, Lock, MapPin, X } from 'lucide-react'
import type { Job } from '../data/jobs'
import { relativePosted } from '../lib/filters'
import { jobPath } from '../lib/jobPath'
import { Button, Chip, CompanyLogo, panelSpring } from './ui'

type Props = {
  job: Job
  onClose: () => void
  /** Company details and the application link need an account. */
  unlocked: boolean
  onRequireAuth: (job: Job) => void
  onRequireSignIn: (job: Job) => void
}

export default function JobPreview({ job, onClose, unlocked, onRequireAuth, onRequireSignIn }: Props) {
  const remote = job.workArrangement === 'Remote'
  const reduceMotion = useReducedMotion()

  return (
    <motion.aside
      className="job-preview ui-card"
      aria-label={`${job.title} at ${job.company}`}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, x: 32 }}
      animate={{ opacity: 1, x: 0 }}
      transition={panelSpring}
    >
      <div className="preview-head">
        <CompanyLogo name={job.company} size="lg" />
        <div className="preview-heading">
          <h2 className="preview-title">{job.title}</h2>
          <p className="preview-company">{job.company}</p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="preview-close"
          onClick={onClose}
          aria-label="Close job preview"
          icon={<X size={16} />}
        />
      </div>

      <div className="preview-meta">
        <p className="preview-location">
          <MapPin size={14} aria-hidden="true" />
          {[job.city, job.country].filter(Boolean).join(', ')}
        </p>
        {remote && <Chip tone="accent">Remote</Chip>}
      </div>

      <div className="preview-tags">
        {job.employmentType && <Chip tone="accent">{job.employmentType}</Chip>}
        {job.workArrangement && !remote && <Chip>{job.workArrangement}</Chip>}
        {job.seniority && <Chip>{job.seniority}</Chip>}
        {job.industry && <Chip>{job.industry}</Chip>}
      </div>

      <div className="preview-salary">
        <Banknote size={16} aria-hidden="true" />
        <span>Salary</span>
        <strong className={job.salary ? '' : 'is-empty'}>{job.salary ?? 'Not disclosed'}</strong>
      </div>

      <dl className="preview-facts">
        <div>
          <dt>Role</dt>
          <dd>{job.role ?? '—'}</dd>
        </div>
        <div>
          <dt>Posted</dt>
          <dd>{relativePosted(job.postedDaysAgo)}</dd>
        </div>
      </dl>

      {job.hiringNow && (
        <Chip tone="accent" icon={<span className="dot" />} className="preview-hiring">
          Actively hiring
        </Chip>
      )}

      {unlocked ? (
        <Button
          variant="primary"
          size="lg"
          block
          href={jobPath(job.id)}
          iconAfter={<ArrowUpRight size={16} aria-hidden="true" />}
        >
          View full job
        </Button>
      ) : (
        <div className="preview-lock">
          <p className="preview-lock-head">
            <Lock size={15} aria-hidden="true" />
            Company details are locked
          </p>
          <p className="preview-lock-text">
            Create a free Jobora account to unlock the company information and the direct application link for this
            role.
          </p>
          <Button
            variant="primary"
            size="lg"
            block
            iconAfter={<ArrowUpRight size={16} aria-hidden="true" />}
            onClick={() => onRequireAuth(job)}
          >
            Unlock this job
          </Button>
          <p className="preview-lock-alt">
            Already a member?{' '}
            <button type="button" className="link-btn" onClick={() => onRequireSignIn(job)}>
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
    </motion.aside>
  )
}
