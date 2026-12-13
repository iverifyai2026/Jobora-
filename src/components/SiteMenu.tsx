import { useEffect, useRef, useState } from 'react'
import { useRouter } from '../lib/router'

export const SITE_PAGES = [
  { path: '/lists', label: 'Job list' },
  { path: '/howitworks', label: 'How it works' },
  { path: '/aboutus', label: 'About us' },
  { path: '/blog', label: 'Blog' },
  { path: '/pricing', label: 'Pricing' },
] as const

/** Legal pages sit under a divider, so the main menu stays short. */
const LEGAL_PAGES = [
  { path: '/privacy', label: 'Privacy policy' },
  { path: '/terms', label: 'Terms of service' },
] as const

/** Menu button in the top right that opens the site pages. */
export default function SiteMenu() {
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

  return (
    <div className="site-menu-wrap" ref={wrapRef}>
      <button
        type="button"
        className="menu-btn"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Open site menu"
        title="Menu"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>

      {open && (
        <div className="site-menu" role="menu">
          {SITE_PAGES.map((page) => (
            <button
              key={page.path}
              type="button"
              className="account-item"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                navigate(page.path)
              }}
            >
              {page.label}
            </button>
          ))}
          <span className="site-menu-divider" role="separator" />
          {LEGAL_PAGES.map((page) => (
            <button
              key={page.path}
              type="button"
              className="account-item account-item-quiet"
              role="menuitem"
              onClick={() => {
                setOpen(false)
                navigate(page.path)
              }}
            >
              {page.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
