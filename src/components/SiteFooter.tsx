import type { MouseEvent } from 'react'
import { FOOTER_GROUPS } from '../lib/footerLinks'
import { useRouter } from '../lib/router'
import type { FooterLink } from '../lib/siteContent'

type Props = {
  /** The links the admin edits on the home page, shown in the bottom row. */
  links?: FooterLink[]
}

/**
 * The site footer: grouped links to the job pages and the public site pages.
 * Every link is a real anchor, so a search engine can follow it.
 */
export default function SiteFooter({ links }: Props) {
  const { navigate } = useRouter()

  // A plain left click on an internal link stays in the app. A new-tab click
  // and an external link keep their normal behaviour.
  const follow = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (!href.startsWith('/')) return
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(href)
  }

  return (
    <footer className="site-footer">
      <div className="site-footer-groups">
        {FOOTER_GROUPS.map((group) => (
          <nav className="site-footer-group" key={group.title} aria-label={group.title}>
            <h2 className="site-footer-title">{group.title}</h2>
            <ul className="site-footer-links">
              {group.links.map((link) => (
                <li key={`${group.title}-${link.href}`}>
                  <a href={link.href} onClick={(event) => follow(event, link.href)}>
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      {links && links.length > 0 && (
        <div className="site-footer-meta">
          {links.map((link, index) => (
            <span key={`${link.label}-${index}`} className="site-page-foot-item">
              {index > 0 && <span aria-hidden="true">·</span>}
              <a href={link.url} onClick={(event) => follow(event, link.url)}>
                {link.label}
              </a>
            </span>
          ))}
        </div>
      )}
    </footer>
  )
}
