import type { ReactNode } from 'react'
import { useRouter } from '../lib/router'

function BrandMark() {
  return (
    <span className="brand-mark auth-brand-mark" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6">
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3c2.6 2.6 2.6 15.4 0 18M12 3c-2.6 2.6-2.6 15.4 0 18" />
      </svg>
    </span>
  )
}

/**
 * Shared frame for every auth screen: the Jobora brand panel on the left and
 * the form card on the right. On a phone the panel folds into a compact
 * header, so the form is the first thing on screen.
 */
export default function AuthShell({ children }: { children: ReactNode }) {
  const { navigate } = useRouter()

  return (
    <div className="auth">
      <aside className="auth-brand">
        <div className="auth-brand-top">
          <BrandMark />
          <span className="auth-wordmark">jobora</span>
        </div>

        <div className="auth-brand-copy">
          <p className="auth-eyebrow">Your Next Move.</p>
          <p className="auth-slogan">
            Find the role.
            <br />
            Open the door.
          </p>
          <p className="auth-slogan-sub">
            The global job map for people who want to move with intent, not luck.
          </p>

          <ul className="auth-points">
            <li>Full job details and company information</li>
            <li>Direct links to the employer's application</li>
            <li>Free to join, no card needed</li>
          </ul>
        </div>

        <p className="auth-brand-foot">Jobora · Your Next Move.</p>
        <span className="auth-orbit" aria-hidden="true" />
      </aside>

      <main className="auth-main">
        <div className="auth-column">
          <div className="auth-mini-brand">
            <BrandMark />
            <span className="auth-wordmark">jobora</span>
          </div>

          <button type="button" className="auth-back" onClick={() => navigate('/')}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M14 6l-6 6 6 6" />
            </svg>
            Back to the map
          </button>

          <div className="auth-card">{children}</div>
        </div>
      </main>
    </div>
  )
}
