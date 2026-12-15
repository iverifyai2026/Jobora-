import { Globe } from 'lucide-react'
import { useRouter } from '../lib/router'
import { Button } from './ui'

const LINKS = [
  { path: '/home', label: 'Job map' },
  { path: '/lists', label: 'Job list' },
  { path: '/pricing', label: 'Pricing' },
  { path: '/blog', label: 'Blog' },
]

/** Top bar for the public pages (pricing, blog, how it works, legal pages). */
export default function SiteHeader() {
  const { navigate, path } = useRouter()

  return (
    <header className="site-topbar">
      <div className="site-topbar-inner">
        <a className="brand" href="/home" aria-label="Jobora home">
          <span className="brand-mark" aria-hidden="true">
            <Globe size={18} strokeWidth={1.7} />
          </span>
          <span className="brand-name">jobora</span>
        </a>

        <nav className="site-nav" aria-label="Site pages">
          {LINKS.map((link) => (
            <button
              key={link.path}
              type="button"
              className={`site-nav-link${path === link.path ? ' is-active' : ''}`}
              aria-current={path === link.path ? 'page' : undefined}
              onClick={() => navigate(link.path)}
            >
              {link.label}
            </button>
          ))}
        </nav>

        <Button variant="secondary" size="sm" className="site-topbar-cta" onClick={() => navigate('/home')}>
          Open the map
        </Button>
      </div>
    </header>
  )
}
