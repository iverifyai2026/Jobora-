import { useEffect, useRef, useState } from 'react'
import type { City } from '../data/cities'
import { formatNumber } from '../lib/filters'
import AccountMenu from './AccountMenu'
import SiteMenu from './SiteMenu'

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
      <a className="brand" href="/home" aria-label="Jobora home">
        <span className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6">
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18M12 3c2.6 2.6 2.6 15.4 0 18M12 3c-2.6 2.6-2.6 15.4 0 18" />
          </svg>
        </span>
        <span className="brand-name">jobora</span>
      </a>

      <div className="search-wrap" ref={wrapRef}>
        <div className={`search ${focused ? 'is-focused' : ''}`}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m16.5 16.5 4 4" />
          </svg>
          <input
            type="search"
            value={query}
            placeholder="Search cities, countries and companies"
            aria-label="Search cities, countries and companies"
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
          {query && (
            <button className="search-clear" type="button" onClick={() => onQueryChange('')} aria-label="Clear search">
              ×
            </button>
          )}
        </div>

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
        <span className="live-pill" title="Open roles on the map">
          <span className="dot" />
          {formatNumber(openRoles)} open roles
        </span>
        <AccountMenu />
        <SiteMenu />
      </div>
    </header>
  )
}
