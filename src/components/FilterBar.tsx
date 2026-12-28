import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown } from 'lucide-react'
import type { Filters } from '../lib/filters'
import { formatNumber, isFiltering } from '../lib/filters'
import { Chip } from './ui'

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

type MenuPlace = {
  left: number
  width: number
  maxHeight: number
  top?: number
  bottom?: number
}

export function Dropdown({ label, value, options, onChange }: DropdownProps) {
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState<MenuPlace | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const btnRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  // The list opens inside the screen. It goes below the button when there is
  // room, and above it when there is not, and its height never runs past the
  // edge. The list itself scrolls, so every option can be reached. It is
  // drawn at the top level of the page, so no card or panel can clip it.
  function openMenu() {
    const rect = btnRef.current?.getBoundingClientRect()
    if (!rect) return
    const gap = 8
    const edge = 8
    const width = Math.max(200, rect.width)
    const left = Math.min(Math.max(edge, rect.left), Math.max(edge, window.innerWidth - width - edge))
    const below = window.innerHeight - rect.bottom - gap - edge
    const above = rect.top - gap - edge
    const want = 296
    if (below >= want || below >= above) {
      setPlace({ left, width, top: rect.bottom + gap, maxHeight: Math.max(120, Math.min(want, below)) })
    } else {
      setPlace({ left, width, bottom: window.innerHeight - rect.top + gap, maxHeight: Math.max(120, Math.min(want, above)) })
    }
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    function onPointerDown(event: MouseEvent) {
      const target = event.target as Node
      if (ref.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    function onScroll(event: Event) {
      // Scrolling inside the list must not close it; only page scroll does.
      if (event.target === document || event.target === window) setOpen(false)
    }
    function onResize() {
      setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open])

  // Bring the chosen option into view when the list opens.
  useEffect(() => {
    if (!open || !value) return
    const menu = menuRef.current
    const chosen = menu?.querySelector<HTMLElement>('.menu-item.is-selected')
    if (!menu || !chosen) return
    menu.scrollTop = Math.max(0, chosen.offsetTop - menu.clientHeight / 2 + chosen.clientHeight / 2)
  }, [open, value])

  return (
    <div className={`dropdown${value ? ' is-active' : ''}`} ref={ref}>
      <button
        type="button"
        ref={btnRef}
        className={`ui-chip ui-chip--interactive dropdown-chip${value ? ' is-active' : ''}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => (open ? setOpen(false) : openMenu())}
      >
        <span className="ui-chip-label">{value || label}</span>
        <ChevronDown size={14} aria-hidden="true" className="chevron" />
      </button>
      {open &&
        place &&
        createPortal(
          <div
            className="menu"
            role="listbox"
            ref={menuRef}
            style={{
              position: 'fixed',
              top: place.top ?? 'auto',
              bottom: place.bottom ?? 'auto',
              left: place.left,
              width: place.width,
              maxHeight: place.maxHeight,
              zIndex: 1600,
            }}
          >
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
          </div>,
          document.body,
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
        <Chip
          onClick={() => onChange({ hiringNow: !filters.hiringNow })}
          active={filters.hiringNow}
          pressed={filters.hiringNow}
          icon={<span className="dot" />}
        >
          Hiring now
        </Chip>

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
