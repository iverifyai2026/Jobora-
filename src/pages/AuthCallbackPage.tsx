import { useEffect, useState } from 'react'
import AuthShell from '../components/AuthShell'
import { Button } from '../components/ui'
import { useAuth } from '../lib/auth'
import { useRouter } from '../lib/router'

/**
 * Landing point for email confirmation, reset links and Google/LinkedIn
 * sign-in. Supabase puts the session in the URL, the client picks it up, and
 * this page waits for it before sending the visitor on.
 */
export default function AuthCallbackPage() {
  const { ready, session } = useAuth()
  const { navigate } = useRouter()
  const [slow, setSlow] = useState(false)

  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const query = new URLSearchParams(window.location.search)
  const providerError = query.get('error_description') ?? hash.get('error_description')
  const providerErrorCode = query.get('error') ?? hash.get('error')

  useEffect(() => {
    if (providerError || providerErrorCode) {
      const provider = hash.get('provider') ?? query.get('provider')
      navigate(provider ? '/login?error=oauth' : '/login?error=link', { replace: true })
      return
    }
    if (!ready) return
    if (session) {
      navigate('/dashboard', { replace: true })
      return
    }
    const timer = window.setTimeout(() => setSlow(true), 6000)
    return () => window.clearTimeout(timer)
  }, [ready, session, providerError, providerErrorCode, navigate])

  return (
    <AuthShell>
      <div className="auth-done ui-card" role="status">
        <span className="auth-spinner auth-spinner-lg" aria-hidden="true" />
        <h1 className="auth-title">{slow ? 'This is taking longer than usual.' : 'Finishing sign-in…'}</h1>
        <p className="auth-lead">
          {slow
            ? 'The sign-in link may have expired or was already used. Sign in again to continue.'
            : 'One moment while we confirm your account.'}
        </p>
        {slow && (
          <Button variant="primary" size="lg" block onClick={() => navigate('/login', { replace: true })}>
            Go to sign in
          </Button>
        )}
      </div>
    </AuthShell>
  )
}
