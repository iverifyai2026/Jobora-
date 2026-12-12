import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import AccountMenu from '../components/AccountMenu'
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
import { EMPTY_FILTERS, formatNumber, relativePosted } from '../lib/filters'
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
  const name = displayName(user)
  const firstName = name.split(' ')[0]

  const [profile, setProfile] = useState<CareerProfile>(emptyCareer)
  const loadedFor = useRef<string | null>(null)
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const [saveError, setSaveError] = useState<string | null>(null)

  const [matches, setMatches] = useState<Job[]>([])
  const [matchTotal, setMatchTotal] = useState(0)
  const [matchCities, setMatchCities] = useState(0)
  const [matchState, setMatchState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')

  const [feedback, setFeedback] = useState('')
  const [feedbackNote, setFeedbackNote] = useState<string | null>(null)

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
    setSaveError(null)
    const result = await saveCareer(profile, user)
    if (!result.ok) {
      setSaveError(result.message)
      setSaveState('error')
      return
    }
    setProfile(result.profile)
    setSaveState('saved')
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
      setFeedbackNote('Write your message first, then open the email.')
      return
    }
    window.location.href = feedbackHref
    setFeedbackNote(`Your email app should open with ${FEEDBACK_EMAIL} filled in. If it does not, write to that address yourself.`)
  }

  return (
    <div className="dash">
      <header className="dash-top">
        <a className="brand" href="/" aria-label="Jobora home">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6">
              <circle cx="12" cy="12" r="9" />
              <path d="M3 12h18M12 3c2.6 2.6 2.6 15.4 0 18M12 3c-2.6 2.6-2.6 15.4 0 18" />
            </svg>
          </span>
          <span className="brand-name">jobora</span>
        </a>
        <div className="dash-top-right">
          <button type="button" className="dash-map-btn" onClick={() => navigate(mapPath)}>
            Open the map
          </button>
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
          <article className="onboard-job dash-pending">
            <p className="onboard-eyebrow">Ready to unlock</p>
            <h2 className="onboard-title">{pending.job.title}</h2>
            <p className="onboard-meta">
              {pending.job.company}
              {pending.job.city ? ` · ${[pending.job.city, pending.job.country].filter(Boolean).join(', ')}` : ''}
            </p>
            {pending.job.salary && <p className="onboard-salary">{pending.job.salary}</p>}
            <a
              className="auth-submit onboard-cta"
              href={pending.job.url}
              target="_blank"
              rel="noreferrer"
              onClick={() => clearPendingJob()}
            >
              View full job and apply
              <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <path d="M7 17 17 7M9 7h8v8" />
              </svg>
            </a>
          </article>
        )}

        <section className="dash-card">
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
              <div className="dash-field">
                <label htmlFor="career-role">Target role</label>
                <select
                  id="career-role"
                  value={profile.role}
                  onChange={(event) => patch({ role: event.target.value as CareerProfile['role'] })}
                >
                  <option value="">Choose a role</option>
                  {ROLE_OPTIONS.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </select>
              </div>

              <div className="dash-field">
                <label htmlFor="career-years">Years of experience</label>
                <select id="career-years" value={profile.years} onChange={(event) => patch({ years: event.target.value })}>
                  <option value="">Choose</option>
                  {YEARS_OPTIONS.map((years) => (
                    <option key={years} value={years}>
                      {years} years
                    </option>
                  ))}
                </select>
              </div>

              <div className="dash-field dash-field-wide">
                <label htmlFor="career-headline">Headline</label>
                <input
                  id="career-headline"
                  type="text"
                  placeholder="Frontend engineer with 5 years in fintech"
                  maxLength={120}
                  value={profile.headline}
                  onChange={(event) => patch({ headline: event.target.value })}
                />
              </div>

              <div className="dash-field dash-field-wide">
                <label htmlFor="career-skills">Skills</label>
                <input
                  id="career-skills"
                  type="text"
                  placeholder="React, TypeScript, design systems"
                  maxLength={240}
                  value={profile.skills}
                  onChange={(event) => patch({ skills: event.target.value })}
                />
                <p className="dash-hint">Separate each skill with a comma. Skills in a job title move it up.</p>
              </div>

              <div className="dash-field">
                <label htmlFor="career-country">Preferred country</label>
                <select
                  id="career-country"
                  value={profile.country}
                  onChange={(event) => patch({ country: event.target.value })}
                >
                  <option value="">Any country</option>
                  {countries.map((country) => (
                    <option key={country} value={country}>
                      {country}
                    </option>
                  ))}
                </select>
              </div>

              <div className="dash-field">
                <label htmlFor="career-work-type">Work type</label>
                <select
                  id="career-work-type"
                  value={profile.workType}
                  onChange={(event) => patch({ workType: event.target.value as CareerProfile['workType'] })}
                >
                  <option value="">Any work type</option>
                  {WORK_TYPE_OPTIONS.map((workType) => (
                    <option key={workType} value={workType}>
                      {workType}
                    </option>
                  ))}
                </select>
              </div>

              <div className="dash-field">
                <label htmlFor="career-employment">Employment</label>
                <select
                  id="career-employment"
                  value={profile.employmentType}
                  onChange={(event) => patch({ employmentType: event.target.value as CareerProfile['employmentType'] })}
                >
                  <option value="">Any employment</option>
                  {EMPLOYMENT_TYPE_OPTIONS.map((employment) => (
                    <option key={employment} value={employment}>
                      {employment}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="dash-form-foot">
              <button type="submit" className="dash-primary" disabled={saveState === 'saving'}>
                {saveState === 'saving' ? 'Saving…' : 'Save summary'}
              </button>
              {saveState === 'saved' && <span className="dash-saved" role="status">Saved to your account.</span>}
              {saveState === 'error' && (
                <span className="dash-save-error" role="alert">
                  {saveError ?? 'Could not save. Try again.'}
                </span>
              )}
            </div>
          </form>
        </section>

        <section className="dash-card">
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
            <p className="dash-empty">Finding roles for you…</p>
          ) : matches.length === 0 ? (
            <p className="dash-empty">No roles match these filters. Widen the country or work type.</p>
          ) : (
            <>
              <ul className="dash-matches">
                {matches.map((job) => (
                  <li key={job.id} className="dash-match">
                    <div className="dash-match-main">
                      <p className="dash-match-title">{job.title}</p>
                      <p className="dash-match-meta">
                        {job.company}
                        {job.city ? ` · ${[job.city, job.country].filter(Boolean).join(', ')}` : ''}
                      </p>
                      <div className="dash-tags">
                        {job.hiringNow && <span className="dash-tag dash-tag-green">Hiring now</span>}
                        {job.salary && <span className="dash-tag">{job.salary}</span>}
                        {job.workArrangement && <span className="dash-tag">{job.workArrangement}</span>}
                        <span className="dash-tag">{relativePosted(job.postedDaysAgo)}</span>
                      </div>
                    </div>
                    {job.url && (
                      <a className="dash-match-link" href={job.url} target="_blank" rel="noreferrer">
                        View role
                        <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                          <path d="M7 17 17 7M9 7h8v8" />
                        </svg>
                      </a>
                    )}
                  </li>
                ))}
              </ul>
              <button type="button" className="dash-ghost" onClick={() => navigate(mapPath)}>
                See {formatNumber(matchTotal)} matching {matchTotal === 1 ? 'role' : 'roles'} on the map
              </button>
            </>
          )}
        </section>

        <section className="dash-card">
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
            <button type="button" className="dash-primary" onClick={() => navigate(mapPath)}>
              Open the filtered map
            </button>
          </div>
        </section>

        <section className="dash-card">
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
            <div className="dash-field">
              <label htmlFor="feedback-message">Your message</label>
              <textarea
                id="feedback-message"
                rows={5}
                maxLength={2000}
                placeholder="What should we change on Jobora?"
                value={feedback}
                onChange={(event) => {
                  setFeedback(event.target.value)
                  setFeedbackNote(null)
                }}
              />
            </div>
            <div className="dash-form-foot">
              <button type="submit" className="dash-primary">
                Open email and send
              </button>
              <a className="dash-quiet-link" href={feedbackHref}>
                Or open a blank email
              </a>
            </div>
            {feedbackNote && (
              <p className="dash-hint" role="status">
                {feedbackNote}
              </p>
            )}
          </form>
        </section>
      </main>
    </div>
  )
}
