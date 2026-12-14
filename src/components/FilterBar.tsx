import { useEffect, useRef, useState } from 'react'
import type { Filters } from '../lib/filters'
import { formatNumber, isFiltering } from '../lib/filters'

type Props = {
  filters: Filters
  onChange: (patch: Partial<Filters>) => void
  onReset: () => void
  resultCount: number
  cityCount: number
  countries: string[]
  roleOptions: string[]
  workTypeOptions: string[]
  employmentTypeOptions: string[]
  ycOptions: string[]
  acceleratorOptions: string[]
  industryOptions: string[]
}

type DropdownProps = {
  label: string
  value: string
  options: string[]
  onChange: (value: string) => void
}

export function Dropdown({ label, value, options, onChange }: DropdownProps) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className={`dropdown ${value ? 'is-active' : ''}`} ref={ref}>
      <button
        type="button"
        className="chip"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((prev) => !prev)}
      >
        <span className="chip-label">{value || label}</span>
        <svg className="chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open && (
        <div className="menu" role="listbox">
          <button
            type="button"
            className={`menu-item ${value ? '' : 'is-selected'}`}
            onClick={() => {
              onChange('')
              setOpen(false)
            }}
          >
            Any {label.toLowerCase()}
          </button>
          {options.map((option) => (
            <button
              key={option}
              type="button"
              role="option"
              aria-selected={value === option}
              className={`menu-item ${value === option ? 'is-selected' : ''}`}
              onClick={() => {
                onChange(option === value ? '' : option)
                setOpen(false)
              }}
            >
              {option}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export default function FilterBar({
  filters,
  onChange,
  onReset,
  resultCount,
  cityCount,
  countries,
  roleOptions,
  workTypeOptions,
  employmentTypeOptions,
  ycOptions,
  acceleratorOptions,
  industryOptions,
}: Props) {
  return (
    <div className="filterbar">
      <div className="chips">
        <button
          type="button"
          className={`chip toggle ${filters.hiringNow ? 'is-on' : ''}`}
          aria-pressed={filters.hiringNow}
          onClick={() => onChange({ hiringNow: !filters.hiringNow })}
        >
          <span className="dot" />
          Hiring now
        </button>

        <Dropdown label="Role" value={filters.role} options={roleOptions} onChange={(value) => onChange({ role: value })} />
        <Dropdown
          label="Location"
          value={filters.country}
          options={countries}
          onChange={(value) => onChange({ country: value })}
        />
        <Dropdown
          label="Work type"
          value={filters.workType}
          options={workTypeOptions}
          onChange={(value) => onChange({ workType: value })}
        />
        <Dropdown
          label="Employment"
          value={filters.employmentType}
          options={employmentTypeOptions}
          onChange={(value) => onChange({ employmentType: value })}
        />
        <Dropdown label="YC" value={filters.yc} options={ycOptions} onChange={(value) => onChange({ yc: value })} />
        <Dropdown
          label="Accelerator"
          value={filters.accelerator}
          options={acceleratorOptions}
          onChange={(value) => onChange({ accelerator: value })}
        />
        <Dropdown
          label="Industry"
          value={filters.industry}
          options={industryOptions}
          onChange={(value) => onChange({ industry: value })}
        />
      </div>

      <div className="filter-summary">
        <span className="summary-count">
          {formatNumber(resultCount)} {resultCount === 1 ? 'role' : 'roles'} in view
          <span className="summary-dim"> · {formatNumber(cityCount)} cities</span>
        </span>
        {isFiltering(filters) && (
          <button type="button" className="reset-link" onClick={onReset}>
            Reset
          </button>
        )}
      </div>
    </div>
  )
}
