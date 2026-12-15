import type { ReactNode } from 'react'
import { ArrowLeft, Globe } from 'lucide-react'
import { useRouter } from '../lib/router'
import { Button } from './ui'

function BrandMark() {
  return (
    <span className="brand-mark auth-brand-mark" aria-hidden="true">
      <Globe size={18} strokeWidth={1.7} />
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

          <Button
            variant="ghost"
            size="sm"
            className="auth-back"
            icon={<ArrowLeft size={15} aria-hidden="true" />}
            onClick={() => navigate('/')}
          >
            Back to the map
          </Button>

          <div className="auth-card">{children}</div>
        </div>
      </main>
    </div>
  )
}
