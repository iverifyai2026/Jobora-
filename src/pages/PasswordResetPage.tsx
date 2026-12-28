import { useState } from 'react'
import type { FormEvent } from 'react'
import { CircleCheck, Eye, EyeOff } from 'lucide-react'
import AuthShell from '../components/AuthShell'
import { Button, Input } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useRouter } from '../lib/router'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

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
          <div className="auth-done ui-card" role="status">
            <h1 className="auth-title">Check your email.</h1>
            <p className="auth-lead">
              If an account exists for <strong className="auth-strong">{email.trim()}</strong>, we sent a link to
              choose a new password. The link expires after a short time.
            </p>
            <Button variant="primary" size="lg" block onClick={() => navigate('/login')}>
              Back to sign in
            </Button>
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
          <Input
            id="reset-email"
            label="Email address"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            error={fieldError ?? undefined}
            onChange={(event) => setEmail(event.target.value)}
            required
          />

          <Button variant="primary" size="lg" block type="submit" disabled={busy}>
            {busy ? (
              <>
                <span className="auth-spinner" aria-hidden="true" />
                Sending…
              </>
            ) : (
              'Send reset link'
            )}
          </Button>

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
        <div className="auth-done ui-card" role="status">
          <span className="auth-spinner auth-spinner-lg" aria-hidden="true" />
          <p className="auth-lead">Checking your reset link…</p>
        </div>
      </AuthShell>
    )
  }

  if (updated) {
    return (
      <AuthShell>
        <div className="auth-done ui-card" role="status">
          <span className="auth-done-icon" aria-hidden="true">
            <CircleCheck size={22} />
          </span>
          <h1 className="auth-title">Password updated.</h1>
          <p className="auth-lead">Your new password is active. You are signed in on this device.</p>
          <Button variant="primary" size="lg" block onClick={() => navigate('/')}>
            Continue to the map
          </Button>
        </div>
      </AuthShell>
    )
  }

  if (!session) {
    return (
      <AuthShell>
        <div className="auth-done ui-card" role="status">
          <h1 className="auth-title">This link expired.</h1>
          <p className="auth-lead">
            Password reset links can only be used once, and they expire. Request a new one to continue.
          </p>
          <Button variant="primary" size="lg" block onClick={() => navigate('/forgot-password')}>
            Request a new link
          </Button>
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

        <Input
          id="new-password"
          label="New password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="At least 8 characters"
          value={password}
          error={fieldError && password.length < 8 ? fieldError : undefined}
          onChange={(event) => setPassword(event.target.value)}
          trailing={
            <button
              type="button"
              className="reveal-btn"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              aria-pressed={showPassword}
            >
              {showPassword ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
            </button>
          }
          required
        />

        <Input
          id="new-password-confirm"
          label="Confirm new password"
          type={showPassword ? 'text' : 'password'}
          autoComplete="new-password"
          placeholder="Repeat your password"
          value={confirm}
          error={fieldError && password.length >= 8 ? fieldError : undefined}
          onChange={(event) => setConfirm(event.target.value)}
          required
        />

        <Button variant="primary" size="lg" block type="submit" disabled={busy}>
          {busy ? (
            <>
              <span className="auth-spinner" aria-hidden="true" />
              Saving…
            </>
          ) : (
            'Save new password'
          )}
        </Button>
      </form>
    </AuthShell>
  )
}
