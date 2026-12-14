import { useEffect } from 'react'
import type { Job } from '../data/jobs'
import { useRouter } from '../lib/router'

type Props = {
  /** The role the visitor wanted to apply to, when there is one. */
  job: Job | null
  onClose: () => void
}

/**
 * The account card. It opens from the "Unlock apply links" button and from any
 * apply link a visitor clicks before signing up. Sign-up and sign-in both send
 * the visitor back with the saved role, so the link is one click away.
 */
export default function AuthPrompt({ job, onClose }: Props) {
  const { navigate } = useRouter()

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [onClose])

  return (
    <div className="auth-prompt-overlay" onClick={onClose}>
      <div
        className="auth-prompt"
        role="dialog"
        aria-modal="true"
        aria-labelledby="auth-prompt-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="preview-close" onClick={onClose} aria-label="Close">
          ×
        </button>

        <span className="auth-prompt-badge" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9">
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" />
          </svg>
        </span>

        <h2 className="auth-prompt-title" id="auth-prompt-title">
          Unlock apply links.
        </h2>
        <p className="auth-prompt-text">
          Make a free account to open the application link for every role. No card.
        </p>

        {job && (
          <p className="auth-prompt-job">
            <span>You chose</span>
            <strong>{job.title}</strong>
            <span>at {job.company}</span>
          </p>
        )}

        <button type="button" className="auth-prompt-primary" onClick={() => navigate('/signup')}>
          Create free account
        </button>
        <button type="button" className="auth-prompt-alt" onClick={() => navigate('/login')}>
          I already have an account
        </button>

        <p className="auth-prompt-foot">Your account and its job details stay private.</p>
      </div>
    </div>
  )
}
