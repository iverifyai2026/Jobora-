import { useEffect, useRef, useState } from 'react'
import { LayoutDashboard, LogIn, LogOut, PenLine } from 'lucide-react'
import { isAdmin } from '../lib/articles'
import { displayName, initialsFor, useAuth } from '../lib/auth'
import { useRouter } from '../lib/router'
import { Button } from './ui'

type Props = {
  /** One plain Sign in link, for the compact home header. */
  minimal?: boolean
}

/** Sign-in entry points for a visitor, or the account menu for a member. */
export default function AccountMenu({ minimal = false }: Props) {
  const { user, ready, signOut } = useAuth()
  const { navigate } = useRouter()
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  if (!ready) return <span className="account-placeholder" aria-hidden="true" />

  if (!user) {
    if (minimal) {
      return (
        <button type="button" className="home-signin-btn" onClick={() => navigate('/login')}>
          Sign in
        </button>
      )
    }
    return (
      <div className="auth-actions">
        <Button variant="ghost" size="sm" icon={<LogIn size={15} aria-hidden="true" />} onClick={() => navigate('/login')}>
          Sign in
        </Button>
        <Button variant="primary" size="sm" onClick={() => navigate('/signup')}>
          Create account
        </Button>
      </div>
    )
  }

  const name = displayName(user)

  return (
    <div className="account" ref={wrapRef}>
      <button
        type="button"
        className="avatar avatar-btn"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account menu for ${name}`}
        title={name}
      >
        {initialsFor(name)}
      </button>

      {open && (
        <div className="account-menu" role="menu">
          <div className="account-identity">
            <span className="account-name">{name}</span>
            <span className="account-email">{user.email}</span>
          </div>
          <button
            type="button"
            className="account-item"
            role="menuitem"
            onClick={() => {
              setOpen(false)
              navigate('/dashboard')
            }}
          >
            <LayoutDashboard size={15} aria-hidden="true" />
            My dashboard
          </button>
          {isAdmin(user) && (
            <button
              type="button"
              className="account-item"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                navigate('/admin/articles')
              }}
            >
              <PenLine size={15} aria-hidden="true" />
              Write articles
            </button>
          )}
          <button
            type="button"
            className="account-item account-item-quiet"
            role="menuitem"
            onClick={async () => {
              setOpen(false)
              await signOut()
              navigate('/')
            }}
          >
            <LogOut size={15} aria-hidden="true" />
            Sign out
          </button>
        </div>
      )}
    </div>
  )
}
