import { useState } from 'react'
import type { FormEvent } from 'react'
import AuthShell from '../components/AuthShell'
import { useAuth } from '../lib/auth'
import { useRouter } from '../lib/router'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
      <path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M4 20 20 4" />}
    </svg>
  )
}

/** Ask for a reset link, then set the new password after the visitor returns. */
export default function PasswordResetPage({ mode }: { mode: 'request' | 'update' }) {
  const { requestPasswordReset, updatePassword, session, ready } = useAuth()
  const { navigate } = useRouter()

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fieldError, setFieldError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const [updated, setUpdated] = useState(false)

  async function onRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError(null)
    setFieldError(null)
    if (!EMAIL_PATTERN.test(email.trim())) {
      setFieldError('Enter a valid email address.')
      return
    }
    setBusy(true)
    const result = await requestPasswordReset(email)
    setBusy(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    setSent(true)
  }

  async function onUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError(null)
    setFieldError(null)
    if (password.length < 8) {
      setFieldError('Use at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setFieldError('The passwords do not match.')
      return
    }
    setBusy(true)
    const result = await updatePassword(password)
    setBusy(false)
    if (!result.ok) {
      setError(result.message)
      return
    }
    setUpdated(true)
  }

  if (mode === 'request') {
    if (sent) {
      return (
        <AuthShell>
          <div className="auth-done" role="status">
            <h1 className="auth-title">Check your email.</h1>
            <p className="auth-lead">
              If an account exists for <strong className="auth-strong">{email.trim()}</strong>, we sent a link to
              choose a new password. The link expires after a short time.
            </p>
            <button type="button" className="auth-submit" onClick={() => navigate('/login')}>
              Back to sign in
            </button>
          </div>
        </AuthShell>
      )
    }

    return (
      <AuthShell>
        <header className="auth-head">
          <p className="auth-eyebrow">Password help</p>
          <h1 className="auth-title">Reset your password.</h1>
          <p className="auth-lead">Enter the email you signed up with and we will send you a reset link.</p>
        </header>

        <form className="auth-form" onSubmit={onRequest} noValidate>
          {error && (
            <p className="auth-alert" role="alert">
              {error}
            </p>
          )}
          <div className={`field${fieldError ? ' has-error' : ''}`}>
            <label htmlFor="reset-email">Email address</label>
            <input
              id="reset-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="you@company.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-invalid={Boolean(fieldError)}
              aria-describedby={fieldError ? 'reset-email-error' : undefined}
              required
            />
            {fieldError && (
              <p className="field-error" id="reset-email-error">
                {fieldError}
              </p>
            )}
          </div>

          <button className="auth-submit" type="submit" disabled={busy}>
            {busy ? (
              <>
                <span className="auth-spinner" aria-hidden="true" />
                Sending…
              </>
            ) : (
              'Send reset link'
            )}
          </button>

          <p className="auth-switch">
            <button type="button" className="auth-link-btn auth-link-strong" onClick={() => navigate('/login')}>
              Back to sign in
            </button>
          </p>
        </form>
      </AuthShell>
    )
  }

  // mode === 'update': the reset link has returned to this page.
  if (!ready) {
    return (
      <AuthShell>
        <div className="auth-done" role="status">
          <span className="auth-spinner auth-spinner-lg" aria-hidden="true" />
          <p className="auth-lead">Checking your reset link…</p>
        </div>
      </AuthShell>
    )
  }

  if (updated) {
    return (
      <AuthShell>
        <div className="auth-done" role="status">
          <span className="auth-done-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2">
              <path d="m5 13 4 4 10-10" />
            </svg>
          </span>
          <h1 className="auth-title">Password updated.</h1>
          <p className="auth-lead">Your new password is active. You are signed in on this device.</p>
          <button type="button" className="auth-submit" onClick={() => navigate('/')}>
            Continue to the map
          </button>
        </div>
      </AuthShell>
    )
  }

  if (!session) {
    return (
      <AuthShell>
        <div className="auth-done" role="status">
          <h1 className="auth-title">This link expired.</h1>
          <p className="auth-lead">
            Password reset links can only be used once, and they expire. Request a new one to continue.
          </p>
          <button type="button" className="auth-submit" onClick={() => navigate('/forgot-password')}>
            Request a new link
          </button>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <header className="auth-head">
        <p className="auth-eyebrow">New password</p>
        <h1 className="auth-title">Choose a new password.</h1>
        <p className="auth-lead">Use at least 8 characters. You will stay signed in after you save it.</p>
      </header>

      <form className="auth-form" onSubmit={onUpdate} noValidate>
        {error && (
          <p className="auth-alert" role="alert">
            {error}
          </p>
        )}

        <div className={`field${fieldError ? ' has-error' : ''}`}>
          <label htmlFor="new-password">New password</label>
          <div className="field-input">
            <input
              id="new-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              placeholder="At least 8 characters"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              aria-invalid={Boolean(fieldError)}
              aria-describedby={fieldError ? 'new-password-error' : undefined}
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
        </div>

        <div className="field">
          <label htmlFor="new-password-confirm">Confirm new password</label>
          <input
            id="new-password-confirm"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Repeat your password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            required
          />
        </div>

        {fieldError && (
          <p className="field-error" id="new-password-error">
            {fieldError}
          </p>
        )}

        <button className="auth-submit" type="submit" disabled={busy}>
          {busy ? (
            <>
              <span className="auth-spinner" aria-hidden="true" />
              Saving…
            </>
          ) : (
            'Save new password'
          )}
        </button>
      </form>
    </AuthShell>
  )
}
