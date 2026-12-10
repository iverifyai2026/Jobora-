import AuthShell from '../components/AuthShell'
import { displayName, useAuth } from '../lib/auth'
import { clearPendingJob, readPendingJob } from '../lib/pendingJob'
import { useRouter } from '../lib/router'

/**
 * The entry point after authentication. Career onboarding itself is a later
 * step, so this page only confirms the account and hands back the job the
 * visitor tried to unlock.
 */
export default function OnboardingPage() {
  const { user, signOut } = useAuth()
  const { navigate } = useRouter()
  const pending = readPendingJob()
  const name = displayName(user)

  return (
    <AuthShell>
      <header className="auth-head">
        <p className="auth-eyebrow">Account created</p>
        <h1 className="auth-title">Welcome to Jobora, {name.split(' ')[0]}.</h1>
        <p className="auth-lead">
          Your career profile and matching come next. Nothing else is needed to unlock the job you picked.
        </p>
      </header>

      {pending ? (
        <article className="onboard-job">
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
          <button type="button" className="auth-link-btn" onClick={() => navigate('/')}>
            Back to the map
          </button>
        </article>
      ) : (
        <div className="auth-form">
          <button type="button" className="auth-submit" onClick={() => navigate('/')}>
            Explore the job map
          </button>
        </div>
      )}

      <p className="auth-switch">
        Signed in as {user?.email}{' '}
        <button
          type="button"
          className="auth-link-btn auth-link-strong"
          onClick={async () => {
            await signOut()
            navigate('/')
          }}
        >
          Sign out
        </button>
      </p>
    </AuthShell>
  )
}
