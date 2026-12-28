import { useEffect, useRef, useState } from 'react'
import { CircleDollarSign, FileText, Globe, Info, List, Menu, PenLine, ShieldCheck, Wrench, X } from 'lucide-react'
import { useRouter } from '../lib/router'
import { Button } from './ui'

export const SITE_PAGES = [
  { path: '/lists', label: 'Job list', icon: List },
  { path: '/howitworks', label: 'How it works', icon: Globe },
  { path: '/aboutus', label: 'About us', icon: Info },
  { path: '/blog', label: 'Blog', icon: FileText },
  { path: '/pricing', label: 'Pricing', icon: CircleDollarSign },
  { path: '/tools', label: 'Tools', icon: Wrench },
] as const

/** Legal pages sit under a divider, so the main menu stays short. */
const LEGAL_PAGES = [
  { path: '/privacy', label: 'Privacy policy', icon: ShieldCheck },
  { path: '/terms', label: 'Terms of service', icon: PenLine },
] as const

type Props = {
  /** Show the label beside the icon, as a dark pill button. */
  withLabel?: boolean
}

/** Menu button in the top right that opens the site pages. */
export default function SiteMenu({ withLabel = false }: Props) {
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
      <Button
        variant="secondary"
        size="sm"
        className={`menu-btn${withLabel ? ' menu-btn--pill' : ''}${open ? ' is-open' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Open site menu"
        title="Menu"
        icon={open ? <X size={18} /> : <Menu size={18} />}
      >
        {withLabel ? 'Menu' : undefined}
      </Button>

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
              <page.icon size={15} aria-hidden="true" />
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
              <page.icon size={15} aria-hidden="true" />
              {page.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
