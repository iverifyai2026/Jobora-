import { useState } from 'react'
import { useAuth } from '../lib/auth'

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.8Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.2 0 5.9-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1A12 12 0 0 0 12 24Z"
      />
      <path fill="#FBBC05" d="M5.4 14.4a7.2 7.2 0 0 1 0-4.8V6.5H1.4a12 12 0 0 0 0 11l4-3.1Z" />
      <path
        fill="#EA4335"
        d="M12 4.8c1.8 0 3.3.6 4.5 1.8l3.4-3.4A12 12 0 0 0 1.4 6.5l4 3.1C6.3 6.9 8.9 4.8 12 4.8Z"
      />
    </svg>
  )
}

/**
 * Real Google OAuth through Supabase. When the project has no Google client ID
 * and secret yet, the button says exactly what is missing instead of pretending
 * to work.
 */
export default function GoogleButton({ disabled }: { disabled?: boolean }) {
  const { signInWithGoogle, googleEnabled } = useAuth()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function start() {
    if (busy) return
    setError(null)

    if (googleEnabled === false) {
      setError(
        'Google sign-in is not configured yet. Add a Google OAuth client ID and secret in Supabase → Authentication → Providers → Google, then reload this page.',
      )
      return
    }

    setBusy(true)
    const result = await signInWithGoogle()
    if (!result.ok) {
      setError(result.message)
      setBusy(false)
    }
  }

  return (
    <div className="google-block">
      <button type="button" className="google-btn" onClick={start} disabled={busy || disabled}>
        <GoogleIcon />
        {busy ? 'Opening Google…' : 'Continue with Google'}
      </button>
      {error && (
        <p className="field-error google-error" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
