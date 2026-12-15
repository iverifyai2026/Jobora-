import type { ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowUpRight, Banknote, Clock, Lock, MapPin, Wifi } from 'lucide-react'
import type { Job } from '../../data/jobs'
import { relativePosted } from '../../lib/filters'
import Button from './Button'
import Chip from './Chip'
import CompanyLogo from './CompanyLogo'
import { easeOutFast } from './motion'

export type JobTag = { label: string; tone?: 'accent' | 'neutral' }

/** The tags a job card shows next to the Remote badge and the salary line. */
export function jobTags(job: Job): JobTag[] {
  const tags: JobTag[] = []
  if (job.workArrangement && job.workArrangement !== 'Remote') tags.push({ label: job.workArrangement })
  if (job.employmentType) tags.push({ label: job.employmentType })
  if (job.seniority) tags.push({ label: job.seniority })
  if (job.role) tags.push({ label: job.role })
  return tags
}

export type JobCardProps = {
  job: Job
  tags?: JobTag[]
  /** Show the city and country line. Default: true. */
  location?: boolean
  /** The main action, usually an ApplyAction. */
  action?: ReactNode
  /** Nested card size for lists inside a dialog. */
  compact?: boolean
  headingLevel?: 2 | 3
  className?: string
  /** Extra content under the facts, such as the locked contact block. */
  children?: ReactNode
}

/**
 * The job card used on the board, the map list, city pages and dialogs.
 * It shows a logo or monogram, the title, the location, a Remote badge and
 * the salary in the accent colour.
 */
export default function JobCard({
  job,
  tags,
  location = true,
  action,
  compact = false,
  headingLevel = 3,
  className = '',
  children,
}: JobCardProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const reduceMotion = useReducedMotion()
  const place = [job.city, job.country].filter(Boolean).join(', ')
  const unmapped = job.locationSource === 'unresolved'
  const remote = job.workArrangement === 'Remote'
  // The Remote badge or the arrangement chip beside the location already says
  // how the role is worked, so the tag row does not repeat it.
  const resolvedTags = (tags ?? jobTags(job)).filter(
    (tag) => tag.label !== 'Remote' && tag.label !== job.workArrangement,
  )
  const showMeta = location || remote || Boolean(job.workArrangement)

  return (
    <motion.article
      className={['job-card', compact ? 'job-card--compact' : '', className].filter(Boolean).join(' ')}
      whileHover={reduceMotion ? undefined : { y: -2 }}
      transition={easeOutFast}
    >
      <div className="job-card-top">
        <CompanyLogo name={job.company} size={compact ? 'sm' : 'md'} className="job-card-logo" />
        <div className="job-card-heading">
          <div className="job-card-head">
            <Heading className="job-card-title">{job.title}</Heading>
            {job.hiringNow && (
              <Chip tone="accent" icon={<span className="dot" />} className="job-card-now">
                Hiring now
              </Chip>
            )}
          </div>
          <p className="job-card-company">{job.company}</p>
        </div>
      </div>

      <div className="job-card-body">
        {showMeta && (
          <div className="job-card-meta">
            {location && (
              <span className={`job-card-location${unmapped ? ' is-unmapped' : ''}`}>
                <MapPin size={14} aria-hidden="true" />
                <span>{place || 'Location not published'}</span>
              </span>
            )}
            {remote ? (
              <Chip tone="accent" icon={<Wifi size={12} aria-hidden="true" />} className="job-card-remote">
                Remote
              </Chip>
            ) : job.workArrangement ? (
              <Chip className="job-card-arrangement">{job.workArrangement}</Chip>
            ) : null}
            {location && unmapped && <Chip className="job-card-unmapped">No map pin</Chip>}
          </div>
        )}

        {resolvedTags.length > 0 && (
          <div className="job-card-tags">
            {resolvedTags.map((tag) => (
              <Chip key={tag.label} tone={tag.tone}>
                {tag.label}
              </Chip>
            ))}
          </div>
        )}

        <div className="job-card-facts">
          <p className="job-card-salary">
            <Banknote size={15} aria-hidden="true" />
            <span className="job-card-salary-label">Salary</span>
            <strong className={`job-card-salary-value${job.salary ? '' : ' is-empty'}`}>
              {job.salary ?? 'Not disclosed'}
            </strong>
          </p>
          <p className="job-card-posted">
            <Clock size={13} aria-hidden="true" />
            <span>{relativePosted(job.postedDaysAgo)}</span>
          </p>
        </div>

        {children}
      </div>

      {action && <div className="job-card-action">{action}</div>}
    </motion.article>
  )
}

type ApplyActionProps = {
  job: Job
  /** Apply links open only for a signed-in member. */
  unlocked: boolean
  onRequireAuth?: (job: Job) => void
}

/** The apply control shared by every card. */
export function ApplyAction({ job, unlocked, onRequireAuth }: ApplyActionProps) {
  if (unlocked) {
    return (
      <Button
        href={job.url}
        target="_blank"
        rel="noreferrer"
        variant="primary"
        iconAfter={<ArrowUpRight size={15} aria-hidden="true" />}
      >
        Apply now
      </Button>
    )
  }

  return (
    <Button
      variant="primary"
      icon={<Lock size={14} aria-hidden="true" />}
      onClick={() => onRequireAuth?.(job)}
      aria-label={`Unlock the apply link for ${job.title}`}
    >
      Unlock to apply
    </Button>
  )
}
