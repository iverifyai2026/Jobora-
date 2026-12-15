import type { ReactNode } from 'react'
import { ArrowUpRight, Lock, MapPin } from 'lucide-react'
import type { Job } from '../../data/jobs'
import { relativePosted } from '../../lib/filters'
import Button from './Button'
import Chip from './Chip'

export type JobTag = { label: string; tone?: 'accent' | 'neutral' }
export type JobFact = { label: string; value: ReactNode }

/** The tags every job card shows. Remote roles and the contract type lead. */
export function jobTags(job: Job): JobTag[] {
  const tags: JobTag[] = []
  const lead = job.workArrangement === 'Remote' ? job.workArrangement : job.employmentType
  if (job.workArrangement) tags.push({ label: job.workArrangement, tone: lead === job.workArrangement ? 'accent' : 'neutral' })
  if (job.employmentType) tags.push({ label: job.employmentType, tone: lead === job.employmentType ? 'accent' : 'neutral' })
  if (job.seniority) tags.push({ label: job.seniority })
  if (job.role) tags.push({ label: job.role })
  return tags
}

export type JobCardProps = {
  job: Job
  tags?: JobTag[]
  facts?: JobFact[]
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

/** The job card used on the board, the map list, city pages and dialogs. */
export default function JobCard({
  job,
  tags,
  facts,
  location = true,
  action,
  compact = false,
  headingLevel = 3,
  className = '',
  children,
}: JobCardProps) {
  const resolvedTags = tags ?? jobTags(job)
  const resolvedFacts = facts ?? [
    { label: 'Salary', value: job.salary ?? 'Not disclosed' },
    { label: 'Posted', value: relativePosted(job.postedDaysAgo) },
  ]
  const Heading = headingLevel === 2 ? 'h2' : 'h3'
  const place = [job.city, job.country].filter(Boolean).join(', ')
  const unmapped = job.locationSource === 'unresolved'

  return (
    <article className={['job-card', compact ? 'job-card--compact' : '', className].filter(Boolean).join(' ')}>
      <div className="job-card-main">
        <div className="job-card-head">
          <Heading className="job-card-title">{job.title}</Heading>
          {job.hiringNow && (
            <Chip tone="accent" icon={<span className="dot" />}>
              Hiring now
            </Chip>
          )}
        </div>

        <p className="job-card-company">{job.company}</p>

        {location && (
          <p className={`job-card-location${unmapped ? ' is-unmapped' : ''}`}>
            <MapPin size={14} aria-hidden="true" />
            <span>{place || 'Location not published'}</span>
            {unmapped && <Chip>No map pin</Chip>}
          </p>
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

        {resolvedFacts.length > 0 && (
          <dl className="job-card-facts">
            {resolvedFacts.map((fact) => (
              <div key={fact.label}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}

        {children}
      </div>

      {action && <div className="job-card-action">{action}</div>}
    </article>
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
