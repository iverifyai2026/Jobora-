import type { MouseEvent } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { CATEGORY_LINKS, WORK_TYPE_LINKS } from '../../lib/browseLinks'
import { useRouter } from '../../lib/router'

/** Job links shown under every tool: the job list first, then a few filters. */
export function relatedJobLinks() {
  const remote = WORK_TYPE_LINKS.find((link) => link.key === 'Remote')
  return [
    { label: 'Job list', href: '/lists' },
    { label: 'All jobs', href: '/' },
    { label: 'Job map', href: '/home' },
    ...(remote ? [{ label: remote.label, href: remote.href }] : []),
    ...CATEGORY_LINKS.slice(0, 6).map((link) => ({ label: link.label, href: link.href })),
  ]
}

/** A "Related jobs" block that links to the Jobora job list and filters. */
export default function RelatedJobs() {
  const { navigate } = useRouter()
  const links = relatedJobLinks()

  const follow = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(href)
  }

  return (
    <section className="tool-section" aria-labelledby="related-jobs-title">
      <h2 className="tool-section-title" id="related-jobs-title">
        Related jobs
      </h2>
      <p className="tool-section-text">
        Ready to use these numbers? See open roles on the Jobora job list.
      </p>
      <ul className="tool-jobs-list">
        {links.map((link) => (
          <li key={link.href}>
            <a className="tool-job-link" href={link.href} onClick={(event) => follow(event, link.href)}>
              {link.label}
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}
