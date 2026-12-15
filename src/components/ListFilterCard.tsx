import { useEffect } from 'react'
import { X } from 'lucide-react'
import { EMPLOYMENT_TYPE_OPTIONS, ROLE_OPTIONS, WORK_TYPE_OPTIONS } from '../data/jobs'
import { formatNumber, isFiltering } from '../lib/filters'
import type { Filters } from '../lib/filters'
import { Dropdown } from './FilterBar'
import { Button, Chip } from './ui'

type Props = {
  filters: Filters
  countries: string[]
  resultCount: number
  onChange: (patch: Partial<Filters>) => void
  onReset: () => void
  onClose: () => void
}

/**
 * The filter card behind the fixed Filters button on the job list.
 *
 * It holds the same controls the map card uses, so a visitor can narrow the
 * list without leaving it. Every change applies at once.
 */
export default function ListFilterCard({
  filters,
  countries,
  resultCount,
  onChange,
  onReset,
  onClose,
}: Props) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="jobs-filter-card" role="dialog" aria-label="Filters" id="jobs-filter-card">
      <div className="jobs-filter-head">
        <h2 className="jobs-filter-title">Filters</h2>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close filters" icon={<X size={16} />} />
      </div>

      <div className="chips jobs-filter-chips">
        <Chip
          onClick={() => onChange({ hiringNow: !filters.hiringNow })}
          active={filters.hiringNow}
          pressed={filters.hiringNow}
          icon={<span className="dot" />}
        >
          Hiring now
        </Chip>

        <Dropdown
          label="Role"
          value={filters.role}
          options={ROLE_OPTIONS}
          onChange={(value) => onChange({ role: value })}
        />
        <Dropdown
          label="Location"
          value={filters.country}
          options={countries}
          onChange={(value) => onChange({ country: value })}
        />
        <Dropdown
          label="Work type"
          value={filters.workType}
          options={WORK_TYPE_OPTIONS}
          onChange={(value) => onChange({ workType: value })}
        />
        <Dropdown
          label="Employment"
          value={filters.employmentType}
          options={[...EMPLOYMENT_TYPE_OPTIONS]}
          onChange={(value) => onChange({ employmentType: value })}
        />
      </div>

      <div className="jobs-filter-foot">
        <Button variant="secondary" onClick={onReset} disabled={!isFiltering(filters)}>
          Reset
        </Button>
        <Button variant="primary" className="jobs-filter-apply" onClick={onClose}>
          Show {formatNumber(resultCount)} {resultCount === 1 ? 'role' : 'roles'}
        </Button>
      </div>
    </div>
  )
}
