import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { CircleCheck, Eye, EyeOff, Lock } from 'lucide-react'
import AuthShell from '../components/AuthShell'
import { Button, Input } from '../components/ui'
import { useAuth } from '../lib/auth'
import type { OAuthProvider } from '../lib/auth'
import { readPendingJob } from '../lib/pendingJob'
import { useRouter } from '../lib/router'

type Mode = 'signin' | 'signup'
type Errors = { name?: string; email?: string; password?: string; confirm?: string }

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

function isEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value.trim())
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path fill="#4285F4" d="M23.5 12.27c0-.85-.08-1.66-.22-2.45H12v4.64h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.09 3.57-5.16 3.57-8.81Z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.96-1.07 7.95-2.91l-3.87-3c-1.08.72-2.45 1.15-4.08 1.15-3.13 0-5.78-2.11-6.73-4.96H1.29v3.1A12 12 0 0 0 12 24Z" />
      <path fill="#FBBC05" d="M5.27 14.28A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.56.37-2.28v-3.1H1.29A12 12 0 0 0 0 12c0 1.94.47 3.77 1.29 5.38l3.98-3.1Z" />
      <path fill="#EA4335" d="M12 4.77c1.76 0 3.35.61 4.6 1.8l3.43-3.43C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.98 3.1C6.22 6.88 8.87 4.77 12 4.77Z" />
    </svg>
  )
}

function LinkedInIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="currentColor"
        d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5ZM3 9h4v12H3V9Zm6.5 0h3.83v1.64h.05c.53-1 1.84-2.06 3.79-2.06 4.05 0 4.8 2.67 4.8 6.14V21h-4v-5.5c0-1.31-.02-3-1.83-3-1.83 0-2.11 1.43-2.11 2.9V21h-4V9Z"
      />
    </svg>
  )
}

export default function AuthPage({ mode }: { mode: Mode }) {
  const { signIn, signInWithProvider, signUp, resendConfirmation } = useAuth()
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
  const [oauthBusy, setOauthBusy] = useState<OAuthProvider | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [resendNote, setResendNote] = useState<string | null>(null)

  const isSignup = mode === 'signup'
  // Every signed-in visitor lands on the dashboard, which shows the job they
  // saved before signing up.
  const nextPath = '/dashboard'

  const urlNote = search.get('error') === 'link'
    ? 'That sign-in link did not work. Open the newest email we sent, or sign in again.'
    : search.get('error') === 'oauth'
      ? 'Sign-in with that account was cancelled or did not finish. Try again, or use email and password.'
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

  async function onProvider(provider: OAuthProvider) {
    if (busy || oauthBusy) return
    setFormError(null)
    setOauthBusy(provider)
    const result = await signInWithProvider(provider)
    if (!result.ok) {
      setFormError(result.message)
      setOauthBusy(null)
    }
    // On success the browser leaves for the provider, so the buttons stay
    // busy until the page unloads.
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

      <div className="auth-oauth">
        <button
          type="button"
          className="auth-oauth-btn auth-oauth-google"
          onClick={() => onProvider('google')}
          disabled={oauthBusy !== null || busy}
        >
          <GoogleIcon />
          <span>{oauthBusy === 'google' ? 'Opening Google…' : 'Continue with Google'}</span>
        </button>
        <button
          type="button"
          className="auth-oauth-btn auth-oauth-linkedin"
          onClick={() => onProvider('linkedin_oidc')}
          disabled={oauthBusy !== null || busy}
        >
          <LinkedInIcon />
          <span>{oauthBusy === 'linkedin_oidc' ? 'Opening LinkedIn…' : 'Continue with LinkedIn'}</span>
        </button>
      </div>
      <p className="auth-oauth-note">
        We receive only your name, email address and profile picture from Google or LinkedIn. We use them only to
        sign you in. We never post for you or sell your data.
      </p>
      <div className="auth-divider" aria-hidden="true">
        <span>or use email</span>
      </div>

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
            only for your account and job updates you ask for. If you continue with Google or LinkedIn, we also
            receive your name and profile picture and use them only for your account.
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
