import { Lock } from 'lucide-react'
import type { Job } from '../data/jobs'
import { useRouter } from '../lib/router'
import { Button, Modal } from './ui'

type Props = {
  /** The role the visitor wanted to apply to, when there is one. */
  job: Job | null
  /** Use the dark home palette. */
  dark?: boolean
  onClose: () => void
}

/**
 * The account card. It opens from the "Unlock apply links" button and from any
 * apply link a visitor clicks before signing up. Sign-up and sign-in both send
 * the visitor back with the saved role, so the link is one click away.
 */
export default function AuthPrompt({ job, dark = false, onClose }: Props) {
  const { navigate } = useRouter()

  return (
    <Modal
      onClose={onClose}
      labelledBy="auth-prompt-title"
      size="md"
      className={`auth-prompt-modal${dark ? ' is-dark' : ''}`}
    >
      <span className="auth-prompt-badge" aria-hidden="true">
        <Lock size={18} />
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

      <Button variant="primary" size="lg" block onClick={() => navigate('/signup')}>
        Create free account
      </Button>
      <Button variant="secondary" block className="auth-prompt-alt" onClick={() => navigate('/login')}>
        I already have an account
      </Button>

      <p className="auth-prompt-foot">Your account and its job details stay private.</p>
    </Modal>
  )
}
