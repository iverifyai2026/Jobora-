import { useMemo } from 'react'
import { ArrowUpRight, Lock } from 'lucide-react'
import type { Job } from '../data/jobs'
import type { CityGroup } from '../lib/cityCards'
import { formatNumber, relativePosted } from '../lib/filters'
import { Button, JobCard, Modal } from './ui'

type Props = {
  city: CityGroup
  jobs: Job[]
  onClose: () => void
  /** Apply links and contact emails need an account. */
  unlocked: boolean
  onRequireAuth: (job: Job) => void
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

  return (
    <Modal onClose={onClose} labelledBy="city-jobs-title" size="lg" flush className="city-jobs" closeLabel="Close job list">
      <header className="city-jobs-head">
        <img className="city-jobs-photo" src={city.photo} alt="" width={44} height={44} />
        <div className="city-jobs-heading">
          <h2 className="city-jobs-title" id="city-jobs-title">
            {city.name}
          </h2>
          <p className="city-jobs-sub">
            {/* A country card already names the country, so it is not
                repeated here. */}
            {city.name === city.country ? '' : `${city.country} · `}
            {formatNumber(ordered.length)} {ordered.length === 1 ? 'open role' : 'open roles'}
          </p>
        </div>
      </header>

      <div className="city-jobs-list">
        {ordered.length === 0 && (
          <p className="city-jobs-empty">No roles in this city match the current filters.</p>
        )}

        {ordered.map((job) => (
          <JobCard
            key={job.id}
            compact
            location={false}
            job={job}
            tags={[
              ...(job.employmentType ? [{ label: job.employmentType, tone: 'accent' as const }] : []),
              ...(job.workArrangement ? [{ label: job.workArrangement }] : []),
              ...(job.seniority ? [{ label: job.seniority }] : []),
              ...(job.role ? [{ label: job.role }] : []),
            ]}
            facts={[
              { label: 'Salary', value: job.salary ?? 'Not disclosed' },
              { label: 'Posted', value: relativePosted(job.postedDaysAgo) },
            ]}
          >
            {unlocked ? (
              <div className="city-job-open">
                <Button
                  variant="primary"
                  href={job.url}
                  target="_blank"
                  rel="noreferrer"
                  block
                  iconAfter={<ArrowUpRight size={15} aria-hidden="true" />}
                >
                  Apply now
                </Button>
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
                  <Lock size={13} aria-hidden="true" />
                  Unlock to apply
                </span>
              </button>
            )}
          </JobCard>
        ))}
      </div>

      {!unlocked && ordered.length > 0 && (
        <footer className="city-jobs-foot">
          <span className="city-jobs-foot-text">Sign up free to unlock every apply link and contact email.</span>
          <Button
            variant="primary"
            iconAfter={<ArrowUpRight size={15} aria-hidden="true" />}
            onClick={() => onRequireAuth(ordered[0])}
          >
            Unlock to apply
          </Button>
        </footer>
      )}
    </Modal>
  )
}
