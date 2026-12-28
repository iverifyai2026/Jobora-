import { useMemo, useState } from 'react'
import { Input, Select } from '../ui'

type Unit = 'days' | 'weeks' | 'months'

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function isoToday(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function parseIso(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  return Number.isNaN(date.getTime()) ? null : date
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days)
  return next
}

function addMonths(date: Date, months: number): Date {
  const target = new Date(date.getFullYear(), date.getMonth() + months, 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(date.getDate(), lastDay))
  return target
}

function isWeekend(date: Date): boolean {
  const day = date.getDay()
  return day === 0 || day === 6
}

function utcDay(date: Date): number {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
}

function formatLong(date: Date): string {
  return new Intl.DateTimeFormat('en-GB', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date)
}

/** Notice period calculator: resignation date and notice length in, last working day out. */
export default function NoticePeriodCalculator() {
  const [resignation, setResignation] = useState(isoToday)
  const [length, setLength] = useState('1')
  const [unit, setUnit] = useState<Unit>('months')
  const [excludeWeekends, setExcludeWeekends] = useState(true)

  const result = useMemo(() => {
    const start = parseIso(resignation)
    if (!start) return { error: 'Enter your resignation date.' }
    const count = Number(length)
    if (!Number.isFinite(count) || count < 1 || Math.floor(count) !== count || count > 1000) {
      return { error: 'Enter a notice length of 1 or more whole days, weeks or months.' }
    }

    let end: Date
    if (unit === 'days' && excludeWeekends) {
      end = new Date(start.getFullYear(), start.getMonth(), start.getDate())
      let counted = 0
      while (counted < count) {
        end = addDays(end, 1)
        if (!isWeekend(end)) counted += 1
      }
    } else if (unit === 'days') {
      end = addDays(start, count)
    } else if (unit === 'weeks') {
      end = addDays(start, count * 7)
    } else {
      end = addMonths(start, count)
    }

    if (excludeWeekends && unit !== 'days') {
      if (end.getDay() === 6) end = addDays(end, -1)
      else if (end.getDay() === 0) end = addDays(end, -2)
    }

    const noticeStart = addDays(start, 1)
    const calendarDays = Math.round((utcDay(end) - utcDay(start)) / 86_400_000)
    let weekdays = 0
    const cursor = new Date(start.getFullYear(), start.getMonth(), start.getDate())
    for (let i = 0; i < calendarDays; i += 1) {
      cursor.setDate(cursor.getDate() + 1)
      if (!isWeekend(cursor)) weekdays += 1
    }

    return {
      endLong: formatLong(end),
      startLong: formatLong(noticeStart),
      calendarDays,
      weekdays,
      weekendEnd: isWeekend(end),
    }
  }, [resignation, length, unit, excludeWeekends])

  return (
    <div className="tool-panel ui-card">
      <form className="tool-form" onSubmit={(event) => event.preventDefault()}>
        <Input
          id="notice-date"
          label="Resignation date"
          type="date"
          value={resignation}
          onChange={(event) => setResignation(event.target.value)}
        />
        <Input
          id="notice-length"
          label="Notice length"
          type="number"
          inputMode="numeric"
          min="1"
          step="1"
          value={length}
          onChange={(event) => setLength(event.target.value)}
        />
        <Select
          id="notice-unit"
          label="Unit"
          value={unit}
          onChange={(event) => setUnit(event.target.value as Unit)}
        >
          <option value="days">Days</option>
          <option value="weeks">Weeks</option>
          <option value="months">Months</option>
        </Select>
        <label className="tool-check" htmlFor="notice-weekends">
          <input
            id="notice-weekends"
            type="checkbox"
            checked={excludeWeekends}
            onChange={(event) => setExcludeWeekends(event.target.checked)}
          />
          <span>Exclude weekends</span>
        </label>
      </form>

      {'error' in result && result.error ? (
        <p className="tool-error" role="alert">
          {result.error}
        </p>
      ) : (
        <div className="tool-results tool-results--notice" aria-live="polite">
          <div className="tool-result tool-result--primary tool-result--wide">
            <span className="tool-result-label">Last working day</span>
            <strong className="tool-result-value">{result.endLong}</strong>
          </div>
          <div className="tool-result">
            <span className="tool-result-label">Notice starts</span>
            <strong className="tool-result-value tool-result-value--sm">{result.startLong}</strong>
          </div>
          <div className="tool-result">
            <span className="tool-result-label">Calendar days</span>
            <strong className="tool-result-value">{result.calendarDays}</strong>
          </div>
          <div className="tool-result">
            <span className="tool-result-label">Weekdays in notice</span>
            <strong className="tool-result-value">{result.weekdays}</strong>
          </div>
        </div>
      )}

      <p className="tool-note">
        The notice starts the day after your resignation date.
        {excludeWeekends ? ' Weekends are not counted.' : ''}
        {result.weekendEnd ? ' The last day falls on a weekend.' : ''} Check your contract for the
        exact rules.
      </p>
    </div>
  )
}
