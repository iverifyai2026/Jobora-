import type { MouseEvent, ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { jobPath } from '../../lib/jobPath'
import { useRouter } from '../../lib/router'
import { ArrowRight, ArrowUpRight, Banknote, Clock, EyeOff, Heart, Lock, MapPin, Wifi } from 'lucide-react'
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
  /** The home feed card, with save and hide controls and a slim footer. */
  variant?: 'default' | 'home'
  saved?: boolean
  onToggleSave?: (job: Job) => void
  onHide?: (job: Job) => void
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
  variant = 'default',
  saved = false,
  onToggleSave,
  onHide,
}: JobCardProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const reduceMotion = useReducedMotion()
  const { navigate } = useRouter()
  const openJob = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(jobPath(job.id))
  }
  const place = [job.city, job.country].filter(Boolean).join(', ')
  const unmapped = job.locationSource === 'unresolved'
  const remote = job.workArrangement === 'Remote'
  // The Remote badge or the arrangement chip beside the location already says
  // how the role is worked, so the tag row does not repeat it.
  const resolvedTags = (tags ?? jobTags(job)).filter(
    (tag) => tag.label !== 'Remote' && tag.label !== job.workArrangement,
  )
  const showMeta = location || remote || Boolean(job.workArrangement)

  if (variant === 'home') {
    const homeTag =
      job.role ?? job.employmentType ?? (job.workArrangement && job.workArrangement !== 'Remote' ? job.workArrangement : null)
    return (
      <motion.article
        className={['job-card', 'job-card-home', className].filter(Boolean).join(' ')}
        whileHover={reduceMotion ? undefined : { y: -2 }}
        transition={easeOutFast}
      >
        <div className="job-card-home-top">
          <CompanyLogo name={job.company} size={compact ? 'sm' : 'md'} className="job-card-logo" />
          <div className="job-card-home-heading">
            <div className="job-card-title-row">
              <Heading className="job-card-title">
                <a className="job-card-title-link" href={jobPath(job.id)} onClick={openJob}>
                  {job.title}
                </a>
              </Heading>
              <div className="job-card-home-icons">
                <button
                  type="button"
                  className={`job-icon-btn${saved ? ' is-saved' : ''}`}
                  aria-label={saved ? `Remove ${job.title} from saved jobs` : `Save ${job.title}`}
                  aria-pressed={saved}
                  title={saved ? 'Saved' : 'Save job'}
                  onClick={() => onToggleSave?.(job)}
                >
                  <Heart size={18} aria-hidden="true" fill={saved ? 'currentColor' : 'none'} />
                </button>
                <button
                  type="button"
                  className="job-icon-btn"
                  aria-label={`Hide ${job.title}`}
                  title="Hide job"
                  onClick={() => onHide?.(job)}
                >
                  <EyeOff size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
            <p className="job-card-company">{job.company}</p>
          </div>
        </div>

        <div className="job-card-home-mid">
          {homeTag && <span className="job-card-home-tag">{homeTag}</span>}
          {remote && <span className="job-card-home-tag is-remote"><Wifi size={12} aria-hidden="true" /> Remote</span>}
          {job.hiringNow && (
            <span className="job-card-home-now">
              <span className="dot" /> Hiring now
            </span>
          )}
        </div>

        <div className="job-card-home-foot">
          <div className="job-card-home-info">
            {location && (
              <span className={`job-card-location${unmapped ? ' is-unmapped' : ''}`}>
                <MapPin size={15} aria-hidden="true" />
                <span>{place || 'Location not published'}</span>
              </span>
            )}
            <span className="job-card-home-time">
              <Clock size={14} aria-hidden="true" />
              <span>{relativePosted(job.postedDaysAgo)}</span>
              {job.salary && (
                <>
                  <span className="job-card-home-sep" aria-hidden="true">·</span>
                  <span className="job-card-home-salary">{job.salary}</span>
                </>
              )}
            </span>
          </div>
          {action && <div className="job-card-home-action">{action}</div>}
        </div>

        {children}
      </motion.article>
    )
  }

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
            <Heading className="job-card-title">
              <a className="job-card-title-link" href={jobPath(job.id)} onClick={openJob}>
                {job.title}
              </a>
            </Heading>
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
  /** Short "Apply" pill for the home feed cards. */
  compact?: boolean
}

/** The apply control shared by every card. */
export function ApplyAction({ job, unlocked, onRequireAuth, compact = false }: ApplyActionProps) {
  const { navigate } = useRouter()
  const icon = compact ? <ArrowRight size={15} aria-hidden="true" /> : <ArrowUpRight size={15} aria-hidden="true" />
  if (unlocked) {
    // The job page checks the role is still open before the employer link.
    return (
      <Button
        variant="primary"
        iconAfter={icon}
        onClick={() => navigate(jobPath(job.id))}
      >
        {compact ? 'Apply' : 'Apply now'}
      </Button>
    )
  }

  return (
    <Button
      variant="primary"
      icon={compact ? undefined : <Lock size={14} aria-hidden="true" />}
      iconAfter={compact ? icon : undefined}
      onClick={() => onRequireAuth?.(job)}
      aria-label={`Unlock the apply link for ${job.title}`}
    >
      {compact ? 'Apply' : 'Unlock to apply'}
    </Button>
  )
}
