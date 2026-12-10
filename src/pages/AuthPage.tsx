import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import AuthShell from '../components/AuthShell'
import GoogleButton from '../components/GoogleButton'
import { useAuth } from '../lib/auth'
import { readPendingJob } from '../lib/pendingJob'
import { useRouter } from '../lib/router'

type Mode = 'signin' | 'signup'
type Errors = { name?: string; email?: string; password?: string; confirm?: string }

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function isEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim())
}

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M4 20 20 4" />}
    </svg>
  )
}

export default function AuthPage({ mode }: { mode: Mode }) {
  const { signIn, signUp, resendConfirmation } = useAuth()
  const { navigate, search } = useRouter()
  const pending = useMemo(() => readPendingJob(), [])

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirm, setShowConfirm] = useState(false)
  const [errors, setErrors] = useState<Errors>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [resendNote, setResendNote] = useState<string | null>(null)

  const isSignup = mode === 'signup'
  // A visitor who signed in from a shared link still lands where they were going.
  const nextPath = pending || search.get('next') === 'onboarding' ? '/onboarding' : '/'

  const urlNote = search.get('error') === 'oauth'
    ? 'Google sign-in was cancelled or did not finish. You can try again or use your email.'
    : search.get('expired') === '1'
      ? 'Your session expired. Sign in again to continue.'
      : null

  function validate(): Errors {
    const next: Errors = {}
    if (isSignup && name.trim().length < 2) next.name = 'Enter your full name.'
    if (!email.trim()) next.email = 'Enter your email address.'
    else if (!isEmail(email)) next.email = 'Enter a valid email address, for example name@company.com.'
    if (!password) next.password = 'Enter your password.'
    else if (isSignup && password.length < 8) next.password = 'Use at least 8 characters.'
    if (isSignup && confirm !== password) next.confirm = 'The passwords do not match.'
    return next
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return

    const found = validate()
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length > 0) return

    setBusy(true)
    const result = isSignup
      ? await signUp({ fullName: name, email, password })
      : await signIn(email, password)

    if (!result.ok) {
      setFormError(result.message)
      setBusy(false)
      return
    }

    setBusy(false)

    if (isSignup && result.needsConfirmation) {
      setSentTo(email.trim())
      return
    }

    navigate(nextPath, { replace: true })
  }

  async function onResend() {
    if (!sentTo) return
    setResendNote(null)
    const result = await resendConfirmation(sentTo)
    setResendNote(result.ok ? 'Confirmation email sent again.' : result.message)
  }

  if (sentTo) {
    return (
      <AuthShell>
        <div className="auth-done" role="status">
          <span className="auth-done-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="m5 13 4 4 10-10" />
            </svg>
          </span>
          <h1 className="auth-title">Check your inbox.</h1>
          <p className="auth-lead">
            We sent a confirmation link to <strong className="auth-strong">{sentTo}</strong>. Open it to finish
            creating your account. The link brings you straight back to Jobora.
          </p>
          {resendNote && <p className="auth-hint">{resendNote}</p>}
          <button type="button" className="auth-submit" onClick={() => navigate('/login', { replace: true })}>
            Go to sign in
          </button>
          <button type="button" className="auth-link-btn" onClick={onResend}>
            Resend the confirmation email
          </button>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <header className="auth-head">
        <p className="auth-eyebrow">{isSignup ? 'Create your account' : 'Welcome back'}</p>
        <h1 className="auth-title">{isSignup ? 'Spot Your Next Move.' : 'Sign in to Jobora.'}</h1>
        <p className="auth-lead">
          {isSignup
            ? 'Create your free Jobora account to unlock full job details, company information and application opportunities.'
            : 'Sign in to unlock job details, company information and direct application links.'}
        </p>
      </header>

      {pending && (
        <div className="auth-pending">
          <span className="auth-pending-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9">
              <rect x="5" y="11" width="14" height="9" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
          </span>
          <span>
            {isSignup ? 'Finish signing up to unlock' : 'Sign in to unlock'}{' '}
            <strong>
              {pending.job.title}
            </strong>{' '}
            at {pending.job.company}.
          </span>
        </div>
      )}

      {urlNote && (
        <p className="auth-alert" role="alert">
          {urlNote}
        </p>
      )}

      <GoogleButton disabled={busy} />

      <div className="auth-divider" role="separator">
        <span>or with email</span>
      </div>

      <form className="auth-form" onSubmit={onSubmit} noValidate>
        {formError && (
          <p className="auth-alert" role="alert">
            {formError}
          </p>
        )}

        {isSignup && (
          <div className={`field${errors.name ? ' has-error' : ''}`}>
            <label htmlFor="full-name">Full name</label>
            <input
              id="full-name"
              name="name"
              type="text"
              autoComplete="name"
              placeholder="Ada Lovelace"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onBlur={() => setErrors((prev) => ({ ...prev, name: isSignup && name.trim().length < 2 ? 'Enter your full name.' : undefined }))}
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'full-name-error' : undefined}
              required
            />
            {errors.name && (
              <p className="field-error" id="full-name-error">
                {errors.name}
              </p>
            )}
          </div>
        )}

        <div className={`field${errors.email ? ' has-error' : ''}`}>
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            onBlur={() =>
              setErrors((prev) => ({
                ...prev,
                email: !email.trim() ? 'Enter your email address.' : isEmail(email) ? undefined : 'Enter a valid email address.',
              }))
            }
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'email-error' : undefined}
            required
          />
          {errors.email && (
            <p className="field-error" id="email-error">
              {errors.email}
            </p>
          )}
        </div>

        <div className={`field${errors.password ? ' has-error' : ''}`}>
          <label htmlFor="password">Password</label>
          <div className="field-input">
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              placeholder={isSignup ? 'At least 8 characters' : 'Your password'}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              onBlur={() =>
                setErrors((prev) => ({
                  ...prev,
                  password: !password
                    ? 'Enter your password.'
                    : isSignup && password.length < 8
                      ? 'Use at least 8 characters.'
                      : undefined,
                }))
              }
              aria-invalid={Boolean(errors.password)}
              aria-describedby={errors.password ? 'password-error' : undefined}
              required
            />
            <button
              type="button"
              className="reveal-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
            >
              <EyeIcon off={showPassword} />
            </button>
          </div>
          {errors.password && (
            <p className="field-error" id="password-error">
              {errors.password}
            </p>
          )}
        </div>

        {isSignup && (
          <div className={`field${errors.confirm ? ' has-error' : ''}`}>
            <label htmlFor="confirm-password">Confirm password</label>
            <div className="field-input">
              <input
                id="confirm-password"
                name="confirm"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Repeat your password"
                value={confirm}
                onChange={(event) => setConfirm(event.target.value)}
                onBlur={() =>
                  setErrors((prev) => ({
                    ...prev,
                    confirm: confirm === password ? undefined : 'The passwords do not match.',
                  }))
                }
                aria-invalid={Boolean(errors.confirm)}
                aria-describedby={errors.confirm ? 'confirm-error' : undefined}
                required
              />
              <button
                type="button"
                className="reveal-btn"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? 'Hide password confirmation' : 'Show password confirmation'}
                aria-pressed={showConfirm}
              >
                <EyeIcon off={showConfirm} />
              </button>
            </div>
            {errors.confirm && (
              <p className="field-error" id="confirm-error">
                {errors.confirm}
              </p>
            )}
          </div>
        )}

        {!isSignup && (
          <div className="auth-row">
            <button type="button" className="auth-link-btn" onClick={() => navigate('/forgot-password')}>
              Forgot password?
            </button>
          </div>
        )}

        <button className="auth-submit" type="submit" disabled={busy}>
          {busy ? (
            <>
              <span className="auth-spinner" aria-hidden="true" />
              {isSignup ? 'Creating account…' : 'Signing in…'}
            </>
          ) : isSignup ? (
            'Create Account'
          ) : (
            'Sign In'
          )}
        </button>

        {isSignup && (
          <p className="auth-legal">
            By creating an account you agree to the Jobora Terms of Service and Privacy Policy. We use your email
            only for your account and job updates you ask for.
          </p>
        )}

        <p className="auth-switch">
          {isSignup ? 'Already have an account?' : 'New to Jobora?'}{' '}
          <button
            type="button"
            className="auth-link-btn auth-link-strong"
            onClick={() => navigate(isSignup ? '/login' : '/signup')}
          >
            {isSignup ? 'Log in' : 'Create an account'}
          </button>
        </p>
      </form>
    </AuthShell>
  )
}
