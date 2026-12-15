import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowUpRight, Globe } from 'lucide-react'
import AccountMenu from '../components/AccountMenu'
import { Button, Input, JobCard, JobListSkeleton, Select, Textarea, useToast } from '../components/ui'
import { CITIES } from '../data/cities'
import type { Job } from '../data/jobs'
import { EMPLOYMENT_TYPE_OPTIONS, ROLE_OPTIONS, WORK_TYPE_OPTIONS } from '../data/jobs'
import { displayName, useAuth } from '../lib/auth'
import {
  careerMapPath,
  careerProgress,
  careerSkillList,
  emptyCareer,
  matchScore,
  readCareer,
  saveCareer,
  YEARS_OPTIONS,
} from '../lib/career'
import type { CareerProfile } from '../lib/career'
import { EMPTY_FILTERS, formatNumber } from '../lib/filters'
import type { Filters } from '../lib/filters'
import { jobRepository } from '../lib/jobsRepository'
import { isEnglishListing } from '../lib/language'
import { clearPendingJob, readPendingJob } from '../lib/pendingJob'
import { useRouter } from '../lib/router'

const FEEDBACK_EMAIL = 'jobora2026@gmail.com'
const WORLD = { west: -180, south: -90, east: 180, north: 90 }
const MATCH_COUNT = 6

/**
 * The member home. It holds the short CV summary, the roles that stay open in
 * that field, a map link that keeps the career filters, and a feedback email.
 */
export default function DashboardPage() {
  const { user } = useAuth()
  const { navigate } = useRouter()
  const { toast } = useToast()
  const name = displayName(user)
  const firstName = name.split(' ')[0]

  const [profile, setProfile] = useState<CareerProfile>(emptyCareer)
  const loadedFor = useRef<string | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  const [matches, setMatches] = useState<Job[]>([])
  const [matchTotal, setMatchTotal] = useState(0)
  const [matchCities, setMatchCities] = useState(0)
  const [matchState, setMatchState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')

  const [feedback, setFeedback] = useState('')

  const pending = useMemo(() => readPendingJob(), [])

  // Load once per account. A token refresh must not overwrite edits in progress.
  useEffect(() => {
    if (!user || loadedFor.current === user.id) return
    loadedFor.current = user.id
    setProfile(readCareer(user))
  }, [user])

  useEffect(() => {
    if (!profile.role) {
      setMatches([])
      setMatchTotal(0)
      setMatchCities(0)
      setMatchState('idle')
      return
    }

    let cancelled = false
    const controller = new AbortController()
    setMatchState('loading')

    const filters: Filters = {
      ...EMPTY_FILTERS,
      role: profile.role,
      workType: profile.workType,
      employmentType: profile.employmentType,
      country: profile.country,
    }

    jobRepository
      .query({ bounds: WORLD, zoom: 2 }, filters, controller.signal)
      .then((page) => {
        if (cancelled) return
        const skills = careerSkillList(profile)
        const ranked = page.jobs
          .filter(isEnglishListing)
          .sort((a, b) => matchScore(b, skills, profile.role) - matchScore(a, skills, profile.role))

        const seen = new Set<string>()
        const top: Job[] = []
        for (const job of ranked) {
          const key = job.title
          if (seen.has(key)) continue
          seen.add(key)
          top.push(job)
          if (top.length === MATCH_COUNT) break
        }

        setMatches(top)
        setMatchTotal(page.total)
        setMatchCities(new Set(page.jobs.map((job) => job.cityId)).size)
        setMatchState('ready')
      })
      .catch((reason: unknown) => {
        if (reason instanceof DOMException && reason.name === 'AbortError') return
        if (cancelled) return
        console.error('[jobora] dashboard matches failed', reason)
        setMatchState('error')
      })

    return () => {
      cancelled = true
      controller.abort()
    }
    // The selects drive the matches directly, so a new pick refreshes them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.role, profile.workType, profile.employmentType, profile.country])

  const countries = useMemo(
    () => [...new Set(CITIES.map((city) => city.country))].sort((a, b) => a.localeCompare(b)),
    [],
  )

  const patch = (value: Partial<CareerProfile>) => {
    setSaveState('idle')
    setProfile((prev) => ({ ...prev, ...value }))
  }

  async function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saveState === 'saving') return
    setSaveState('saving')
    const result = await saveCareer(profile, user)
    if (!result.ok) {
      toast(result.message, 'error')
      setSaveState('error')
      return
    }
    setProfile(result.profile)
    setSaveState('saved')
    toast('Saved to your account.', 'success')
  }

  const progress = careerProgress(profile)
  const mapPath = careerMapPath(profile)

  const feedbackBody = `${feedback.trim()}\n\n—\n${name}${user?.email ? ` (${user.email})` : ''}`
  const feedbackHref = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent(
    `Jobora feedback${profile.role ? ` from a ${profile.role} candidate` : ''}`,
  )}&body=${encodeURIComponent(feedbackBody)}`

  function onSendFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (feedback.trim().length < 5) {
      toast('Write your message first, then open the email.', 'error')
      return
    }
    window.location.href = feedbackHref
    toast(`Your email app should open with ${FEEDBACK_EMAIL} filled in. If it does not, write to that address yourself.`, 'info')
  }

  return (
    <div className="dash">
      <header className="dash-top">
        <a className="brand" href="/" aria-label="Jobora home">
          <span className="brand-mark" aria-hidden="true">
            <Globe size={18} strokeWidth={1.7} />
          </span>
          <span className="brand-name">jobora</span>
        </a>
        <div className="dash-top-right">
          <Button variant="secondary" size="sm" onClick={() => navigate(mapPath)}>
            Open the map
          </Button>
          <AccountMenu />
        </div>
      </header>

      <main className="dash-main">
        <section className="dash-head">
          <p className="dash-eyebrow">Your dashboard</p>
          <h1 className="dash-title">Welcome, {firstName}.</h1>
          <p className="dash-lead">
            Add a short CV summary. Jobora then shows the roles that stay open in your field and opens the map
            with your filters.
          </p>
        </section>

        {pending && (
          <article className="onboard-job dash-pending ui-card">
            <p className="onboard-eyebrow">Ready to unlock</p>
            <h2 className="onboard-title">{pending.job.title}</h2>
            <p className="onboard-meta">
              {pending.job.company}
              {pending.job.city ? ` · ${[pending.job.city, pending.job.country].filter(Boolean).join(', ')}` : ''}
            </p>
            {pending.job.salary && <p className="onboard-salary">{pending.job.salary}</p>}
            <Button
              variant="primary"
              href={pending.job.url}
              target="_blank"
              rel="noreferrer"
              className="onboard-cta"
              iconAfter={<ArrowUpRight size={15} aria-hidden="true" />}
              onClick={() => clearPendingJob()}
            >
              View full job and apply
            </Button>
          </article>
        )}

        <section className="dash-card ui-card">
          <header className="dash-card-head">
            <div>
              <h2 className="dash-card-title">CV summary</h2>
              <p className="dash-card-note">
                {progress === 0
                  ? 'Fill the fields below. A target role is enough to start.'
                  : `${progress} of 7 details added. Only you can see this summary.`}
              </p>
            </div>
          </header>

          <form className="dash-form" onSubmit={onSave}>
            <div className="dash-grid">
              <Select
                id="career-role"
                label="Target role"
                value={profile.role}
                onChange={(event) => patch({ role: event.target.value as CareerProfile['role'] })}
              >
                <option value="">Choose a role</option>
                {ROLE_OPTIONS.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </Select>

              <Select
                id="career-years"
                label="Years of experience"
                value={profile.years}
                onChange={(event) => patch({ years: event.target.value })}
              >
                <option value="">Choose</option>
                {YEARS_OPTIONS.map((years) => (
                  <option key={years} value={years}>
                    {years} years
                  </option>
                ))}
              </Select>

              <Input
                id="career-headline"
                label="Headline"
                containerClassName="dash-field-wide"
                type="text"
                placeholder="Frontend engineer with 5 years in fintech"
                maxLength={120}
                value={profile.headline}
                onChange={(event) => patch({ headline: event.target.value })}
              />

              <Input
                id="career-skills"
                label="Skills"
                containerClassName="dash-field-wide"
                type="text"
                placeholder="React, TypeScript, design systems"
                maxLength={240}
                hint="Separate each skill with a comma. Skills in a job title move it up."
                value={profile.skills}
                onChange={(event) => patch({ skills: event.target.value })}
              />

              <Select
                id="career-country"
                label="Preferred country"
                value={profile.country}
                onChange={(event) => patch({ country: event.target.value })}
              >
                <option value="">Any country</option>
                {countries.map((country) => (
                  <option key={country} value={country}>
                    {country}
                  </option>
                ))}
              </Select>

              <Select
                id="career-work-type"
                label="Work type"
                value={profile.workType}
                onChange={(event) => patch({ workType: event.target.value as CareerProfile['workType'] })}
              >
                <option value="">Any work type</option>
                {WORK_TYPE_OPTIONS.map((workType) => (
                  <option key={workType} value={workType}>
                    {workType}
                  </option>
                ))}
              </Select>

              <Select
                id="career-employment"
                label="Employment"
                value={profile.employmentType}
                onChange={(event) => patch({ employmentType: event.target.value as CareerProfile['employmentType'] })}
              >
                <option value="">Any employment</option>
                {EMPLOYMENT_TYPE_OPTIONS.map((employment) => (
                  <option key={employment} value={employment}>
                    {employment}
                  </option>
                ))}
              </Select>
            </div>

            <div className="dash-form-foot">
              <Button variant="primary" type="submit" disabled={saveState === 'saving'}>
                {saveState === 'saving' ? 'Saving…' : 'Save summary'}
              </Button>
            </div>
          </form>
        </section>

        <section className="dash-card ui-card">
          <header className="dash-card-head">
            <div>
              <h2 className="dash-card-title">Evergreen matches</h2>
              <p className="dash-card-note">
                {profile.role
                  ? `Roles in ${profile.role.toLowerCase()} that stay open all year.`
                  : 'Pick a target role to see matches.'}
              </p>
            </div>
          </header>

          {!profile.role ? (
            <p className="dash-empty">Your matches appear here after you choose a target role.</p>
          ) : matchState === 'error' ? (
            <p className="dash-empty">Could not load matches now. Save your summary and try again.</p>
          ) : matchState === 'loading' && matches.length === 0 ? (
            <div role="status">
              <span className="sr-only">Finding roles for you…</span>
              <JobListSkeleton count={3} />
            </div>
          ) : matches.length === 0 ? (
            <p className="dash-empty">No roles match these filters. Widen the country or work type.</p>
          ) : (
            <>
              <ul className="dash-matches">
                {matches.map((job) => (
                  <li key={job.id}>
                    <JobCard
                      compact
                      job={job}
                      action={
                        job.url ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            href={job.url}
                            target="_blank"
                            rel="noreferrer"
                            iconAfter={<ArrowUpRight size={14} aria-hidden="true" />}
                          >
                            View role
                          </Button>
                        ) : undefined
                      }
                    />
                  </li>
                ))}
              </ul>
              <Button variant="ghost" className="dash-ghost" onClick={() => navigate(mapPath)}>
                See {formatNumber(matchTotal)} matching {matchTotal === 1 ? 'role' : 'roles'} on the map
              </Button>
            </>
          )}
        </section>

        <section className="dash-card ui-card">
          <header className="dash-card-head">
            <div>
              <h2 className="dash-card-title">Your map</h2>
              <p className="dash-card-note">
                {profile.role
                  ? `The map opens filtered to ${profile.role.toLowerCase()}${profile.workType ? `, ${profile.workType.toLowerCase()}` : ''}${profile.country ? `, ${profile.country}` : ''}.`
                  : 'The map follows your career filters once you set them.'}
              </p>
            </div>
          </header>
          <div className="dash-map-row">
            <div className="dash-stat">
              <strong>{formatNumber(matchTotal)}</strong>
              <span>roles in your field</span>
            </div>
            <div className="dash-stat">
              <strong>{formatNumber(matchCities)}</strong>
              <span>cities hiring</span>
            </div>
            <Button variant="primary" className="dash-map-open" onClick={() => navigate(mapPath)}>
              Open the filtered map
            </Button>
          </div>
        </section>

        <section className="dash-card ui-card">
          <header className="dash-card-head">
            <div>
              <h2 className="dash-card-title">Feedback</h2>
              <p className="dash-card-note">
                Tell us what works and what does not. Your message opens in your own email app, addressed to{' '}
                <span className="dash-strong">{FEEDBACK_EMAIL}</span>.
              </p>
            </div>
          </header>

          <form className="dash-form" onSubmit={onSendFeedback}>
            <Textarea
              id="feedback-message"
              label="Your message"
              rows={5}
              maxLength={2000}
              placeholder="What should we change on Jobora?"
              value={feedback}
              onChange={(event) => setFeedback(event.target.value)}
            />
            <div className="dash-form-foot">
              <Button variant="primary" type="submit">
                Open email and send
              </Button>
              <a className="dash-quiet-link" href={feedbackHref}>
                Or open a blank email
              </a>
            </div>
          </form>
        </section>
      </main>
    </div>
  )
}
