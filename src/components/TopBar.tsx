import { useEffect, useRef, useState } from 'react'
import { Globe, Search, X } from 'lucide-react'
import type { City } from '../data/cities'
import { formatNumber } from '../lib/filters'
import AccountMenu from './AccountMenu'
import SiteMenu from './SiteMenu'
import { Chip, Input } from './ui'

type Props = {
  query: string
  onQueryChange: (value: string) => void
  suggestions: City[]
  cityCompanies: Map<string, number>
  onPickCity: (id: string) => void
  openRoles: number
}

export default function TopBar({
  query,
  onQueryChange,
  suggestions,
  cityCompanies,
  onPickCity,
  openRoles,
}: Props) {
  const [focused, setFocused] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!wrapRef.current?.contains(event.target as Node)) setFocused(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    return () => document.removeEventListener('mousedown', onPointerDown)
  }, [])

  const showSuggestions = focused && query.trim().length > 0 && suggestions.length > 0

  return (
    <header className="topbar">
      <a className="brand" href="/" aria-label="Jobora home">
        <span className="brand-mark" aria-hidden="true">
          <Globe size={18} strokeWidth={1.7} />
        </span>
        <span className="brand-name">jobora</span>
      </a>

      <div className="search-wrap" ref={wrapRef}>
        <Input
          pill
          type="search"
          value={query}
          placeholder="Search cities, countries and companies"
          aria-label="Search cities, countries and companies"
          icon={<Search size={18} />}
          containerClassName="search-field"
          className="search-input"
          trailing={
            query ? (
              <button className="ui-input-clear" type="button" onClick={() => onQueryChange('')} aria-label="Clear search">
                <X size={16} aria-hidden="true" />
              </button>
            ) : undefined
          }
          onChange={(event) => onQueryChange(event.target.value)}
          onFocus={() => setFocused(true)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && suggestions[0]) {
              onPickCity(suggestions[0].id)
              setFocused(false)
            }
            if (event.key === 'Escape') setFocused(false)
          }}
        />

        {showSuggestions && (
          <ul className="suggestions">
            {suggestions.map((city) => (
              <li key={city.id}>
                <button
                  type="button"
                  onClick={() => {
                    onPickCity(city.id)
                    setFocused(false)
                  }}
                >
                  <span className="suggestion-dot" style={{ background: city.accent }} />
                  <span className="suggestion-city">{city.name}</span>
                  <span className="suggestion-country">{city.country}</span>
                  <span className="suggestion-count">
                    {formatNumber(cityCompanies.get(city.id) ?? 0)} companies
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="topbar-right">
        <Chip tone="accent" icon={<span className="dot" />} className="live-pill" title="Open roles on the map">
          {formatNumber(openRoles)} open roles
        </Chip>
        <AccountMenu />
        <SiteMenu />
      </div>
    </header>
  )
}
