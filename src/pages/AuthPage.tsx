import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { CircleCheck, Eye, EyeOff, Lock } from 'lucide-react'
import AuthShell from '../components/AuthShell'
import { Button, Input } from '../components/ui'
import { useAuth } from '../lib/auth'
import { readPendingJob } from '../lib/pendingJob'
import { useRouter } from '../lib/router'

type Mode = 'signin' | 'signup'
type Errors = { name?: string; email?: string; password?: string; confirm?: string }

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function isEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim())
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
  // Every signed-in visitor lands on the dashboard, which shows the job they
  // saved before signing up.
  const nextPath = '/dashboard'

  const urlNote = search.get('error') === 'link'
    ? 'That sign-in link did not work. Open the newest email we sent, or sign in again.'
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
        <div className="auth-done ui-card" role="status">
          <span className="auth-done-icon" aria-hidden="true">
            <CircleCheck size={22} />
          </span>
          <h1 className="auth-title">Check your inbox.</h1>
          <p className="auth-lead">
            We sent a confirmation link to <strong className="auth-strong">{sentTo}</strong>. Open it to finish
            creating your account. The link brings you straight back to Jobora.
          </p>
          {resendNote && <p className="auth-hint">{resendNote}</p>}
          <Button variant="primary" size="lg" block onClick={() => navigate('/login', { replace: true })}>
            Go to sign in
          </Button>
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
            <Lock size={15} />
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

      <form className="auth-form" onSubmit={onSubmit} noValidate>
        {formError && (
          <p className="auth-alert" role="alert">
            {formError}
          </p>
        )}

        {isSignup && (
          <Input
            id="full-name"
            name="name"
            label="Full name"
            type="text"
            autoComplete="name"
            placeholder="Ada Lovelace"
            value={name}
            error={errors.name}
            onChange={(event) => setName(event.target.value)}
            onBlur={() => setErrors((prev) => ({ ...prev, name: isSignup && name.trim().length < 2 ? 'Enter your full name.' : undefined }))}
            required
          />
        )}

        <Input
          id="email"
          name="email"
          label="Email address"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={email}
          error={errors.email}
          onChange={(event) => setEmail(event.target.value)}
          onBlur={() =>
            setErrors((prev) => ({
              ...prev,
              email: !email.trim() ? 'Enter your email address.' : isEmail(email) ? undefined : 'Enter a valid email address.',
            }))
          }
          required
        />

        <Input
          id="password"
          name="password"
          label="Password"
          type={showPassword ? 'text' : 'password'}
          autoComplete={isSignup ? 'new-password' : 'current-password'}
          placeholder={isSignup ? 'At least 8 characters' : 'Your password'}
          value={password}
          error={errors.password}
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

        {isSignup && (
          <Input
            id="confirm-password"
            name="confirm"
            label="Confirm password"
            type={showConfirm ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Repeat your password"
            value={confirm}
            error={errors.confirm}
            onChange={(event) => setConfirm(event.target.value)}
            onBlur={() =>
              setErrors((prev) => ({
                ...prev,
                confirm: confirm === password ? undefined : 'The passwords do not match.',
              }))
            }
            trailing={
              <button
                type="button"
                className="reveal-btn"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? 'Hide password confirmation' : 'Show password confirmation'}
                aria-pressed={showConfirm}
              >
                {showConfirm ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
              </button>
            }
            required
          />
        )}

        {!isSignup && (
          <div className="auth-row">
            <button type="button" className="auth-link-btn" onClick={() => navigate('/forgot-password')}>
              Forgot password?
            </button>
          </div>
        )}

        <Button variant="primary" size="lg" block type="submit" disabled={busy}>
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
        </Button>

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
