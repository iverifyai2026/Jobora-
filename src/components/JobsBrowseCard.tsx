import { useMemo } from 'react'
import type { MouseEvent } from 'react'
import { CITIES } from '../data/cities'
import type { Job } from '../data/jobs'
import {
  CATEGORY_LINKS,
  CITY_LINKS,
  COUNTRY_LINKS,
  WORK_TYPE_LINKS,
} from '../lib/browseLinks'
import type { BrowseLink } from '../lib/browseLinks'
import { normaliseCityName } from '../lib/cityPages'
import { formatNumber } from '../lib/filters'
import { useRouter } from '../lib/router'

type Props = {
  /** The roles behind the counts next to each link. */
  jobs: Job[]
}

const CITY_ID_BY_NAME = new Map(CITIES.map((city) => [normaliseCityName(city.name), city.id]))

type LinkGroupProps = {
  title: string
  links: BrowseLink[]
  counts: Map<string, number>
  onFollow: (event: MouseEvent<HTMLAnchorElement>, href: string) => void
}

function LinkGroup({ title, links, counts, onFollow }: LinkGroupProps) {
  return (
    <div className="jobs-browse-group">
      <h3 className="jobs-browse-group-title">{title}</h3>
      <ul className="jobs-browse-links">
        {links.map((link) => {
          const count = counts.get(link.key) ?? 0
          return (
            <li key={link.key}>
              <a
                className="jobs-browse-link"
                href={link.href}
                onClick={(event) => onFollow(event, link.href)}
              >
                <span>{link.label}</span>
                {count > 0 && <span className="jobs-browse-count">{formatNumber(count)}</span>}
              </a>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function busiestFirst(links: BrowseLink[], counts: Map<string, number>): BrowseLink[] {
  return [...links].sort(
    (a, b) =>
      (counts.get(b.key) ?? 0) - (counts.get(a.key) ?? 0) || a.label.localeCompare(b.label),
  )
}

/**
 * A card below the first ten roles. It groups the open roles by category, work
 * type, country and city, and every chip is a real link: the filter links open
 * the job list with that filter set, and the city links open the city page.
 */
export default function JobsBrowseCard({ jobs }: Props) {
  const { navigate } = useRouter()

  const counts = useMemo(() => {
    const category = new Map<string, number>()
    const workType = new Map<string, number>()
    const country = new Map<string, number>()
    const city = new Map<string, number>()
    const bump = (map: Map<string, number>, key: string) =>
      map.set(key, (map.get(key) ?? 0) + 1)

    for (const job of jobs) {
      if (job.role) bump(category, job.role)
      if (job.workArrangement) bump(workType, job.workArrangement)
      if (job.country) bump(country, job.country)
      const cityId = CITY_ID_BY_NAME.get(normaliseCityName(job.city))
      if (cityId) bump(city, cityId)
    }
    return { category, workType, country, city }
  }, [jobs])

  // A plain left click stays in the app. A new-tab click keeps the real href.
  const follow = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    navigate(href)
  }

  return (
    <section className="jobs-browse" aria-labelledby="jobs-browse-title">
      <div className="jobs-browse-head">
        <h2 className="jobs-browse-title" id="jobs-browse-title">
          Browse jobs
        </h2>
        <p className="jobs-browse-sub">
          Open roles by category, work type, country and city. Every link opens the list with that
          choice made.
        </p>
      </div>

      <LinkGroup
        title="By category"
        links={CATEGORY_LINKS}
        counts={counts.category}
        onFollow={follow}
      />
      <LinkGroup
        title="By work type"
        links={WORK_TYPE_LINKS}
        counts={counts.workType}
        onFollow={follow}
      />
      <LinkGroup
        title="By country"
        links={busiestFirst(COUNTRY_LINKS, counts.country)}
        counts={counts.country}
        onFollow={follow}
      />
      <LinkGroup
        title="By city"
        links={busiestFirst(CITY_LINKS, counts.city)}
        counts={counts.city}
        onFollow={follow}
      />
    </section>
  )
}
