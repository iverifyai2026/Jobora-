import { useMemo, useState } from 'react'
import { Plus, X } from 'lucide-react'
import { Button, Input, Select } from '../ui'

type ZoneOption = { city: string; zone: string }

const CURATED: ZoneOption[] = [
  { city: 'Auckland', zone: 'Pacific/Auckland' },
  { city: 'Sydney', zone: 'Australia/Sydney' },
  { city: 'Tokyo', zone: 'Asia/Tokyo' },
  { city: 'Seoul', zone: 'Asia/Seoul' },
  { city: 'Shanghai', zone: 'Asia/Shanghai' },
  { city: 'Hong Kong', zone: 'Asia/Hong_Kong' },
  { city: 'Singapore', zone: 'Asia/Singapore' },
  { city: 'Manila', zone: 'Asia/Manila' },
  { city: 'Bangkok', zone: 'Asia/Bangkok' },
  { city: 'Jakarta', zone: 'Asia/Jakarta' },
  { city: 'Mumbai', zone: 'Asia/Kolkata' },
  { city: 'Karachi', zone: 'Asia/Karachi' },
  { city: 'Dubai', zone: 'Asia/Dubai' },
  { city: 'Moscow', zone: 'Europe/Moscow' },
  { city: 'Istanbul', zone: 'Europe/Istanbul' },
  { city: 'Athens', zone: 'Europe/Athens' },
  { city: 'Johannesburg', zone: 'Africa/Johannesburg' },
  { city: 'Cairo', zone: 'Africa/Cairo' },
  { city: 'Nairobi', zone: 'Africa/Nairobi' },
  { city: 'Lagos', zone: 'Africa/Lagos' },
  { city: 'Berlin', zone: 'Europe/Berlin' },
  { city: 'Paris', zone: 'Europe/Paris' },
  { city: 'Amsterdam', zone: 'Europe/Amsterdam' },
  { city: 'Madrid', zone: 'Europe/Madrid' },
  { city: 'Rome', zone: 'Europe/Rome' },
  { city: 'Stockholm', zone: 'Europe/Stockholm' },
  { city: 'Lisbon', zone: 'Europe/Lisbon' },
  { city: 'London', zone: 'Europe/London' },
  { city: 'Dublin', zone: 'Europe/Dublin' },
  { city: 'São Paulo', zone: 'America/Sao_Paulo' },
  { city: 'Buenos Aires', zone: 'America/Argentina/Buenos_Aires' },
  { city: 'New York', zone: 'America/New_York' },
  { city: 'Toronto', zone: 'America/Toronto' },
  { city: 'Chicago', zone: 'America/Chicago' },
  { city: 'Mexico City', zone: 'America/Mexico_City' },
  { city: 'Denver', zone: 'America/Denver' },
  { city: 'Los Angeles', zone: 'America/Los_Angeles' },
  { city: 'Vancouver', zone: 'America/Vancouver' },
  { city: 'Honolulu', zone: 'Pacific/Honolulu' },
]

const DEFAULT_TARGETS = [
  'America/New_York',
  'Europe/London',
  'Europe/Berlin',
  'Asia/Tokyo',
  'Asia/Singapore',
]

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function browserZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/London'
  } catch {
    return 'Europe/London'
  }
}

function prettyZone(zone: string): string {
  const last = zone.split('/').pop() ?? zone
  return last.replace(/_/g, ' ')
}

function partsInZone(instant: Date, timeZone: string) {
  const dtf = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const map: Record<string, string> = {}
  for (const part of dtf.formatToParts(instant)) {
    if (part.type !== 'literal') map[part.type] = part.value
  }
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour: Number(map.hour) % 24,
    minute: Number(map.minute),
    second: Number(map.second),
  }
}

/** The zone's offset from UTC at this instant, in milliseconds. */
function offsetMs(instant: Date, timeZone: string): number {
  const p = partsInZone(instant, timeZone)
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second)
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000
}

/** Turn a wall-clock date and time in one zone into the real UTC instant. */
function zonedToUtc(date: string, time: string, timeZone: string): Date | null {
  const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  const tm = /^(\d{2}):(\d{2})/.exec(time)
  if (!dm || !tm) return null
  const guess = Date.UTC(
    Number(dm[1]),
    Number(dm[2]) - 1,
    Number(dm[3]),
    Number(tm[1]),
    Number(tm[2]),
  )
  const first = guess - offsetMs(new Date(guess), timeZone)
  const second = guess - offsetMs(new Date(first), timeZone)
  const instant = new Date(second)
  return Number.isNaN(instant.getTime()) ? null : instant
}

function todayInZone(timeZone: string): string {
  const p = partsInZone(new Date(), timeZone)
  return `${p.year}-${pad(p.month)}-${pad(p.day)}`
}

function dateLabel(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(instant)
}

function offsetLabel(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    timeZoneName: 'shortOffset',
  }).formatToParts(instant)
  return parts.find((part) => part.type === 'timeZoneName')?.value ?? ''
}

function clockFromMinutes(total: number): string {
  const rounded = Math.round(total)
  const minutes = ((rounded % 1440) + 1440) % 1440
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`
}

/** 09:00–17:00 in minutes from midnight. */
const WORK_START = 9 * 60
const WORK_END = 17 * 60

/** Time zone converter: one time in, the same moment in 2–5 other cities out. */
export default function TimeZoneConverter() {
  const zoneOptions = useMemo<ZoneOption[]>(() => {
    const detected = browserZone()
    if (CURATED.some((option) => option.zone === detected)) return CURATED
    return [{ city: prettyZone(detected), zone: detected }, ...CURATED]
  }, [])

  const [source, setSource] = useState(browserZone)
  const [date, setDate] = useState(() => todayInZone(browserZone()))
  const [time, setTime] = useState('09:00')
  const [targets, setTargets] = useState<string[]>(() => {
    const detected = browserZone()
    const picked = DEFAULT_TARGETS.filter((zone) => zone !== detected).slice(0, 4)
    const options = CURATED.map((option) => option.zone)
    return picked.filter((zone) => options.includes(zone))
  })

  const instant = useMemo(() => zonedToUtc(date, time, source), [date, time, source])

  const sourceParts = instant ? partsInZone(instant, source) : null
  const sourceWorking =
    sourceParts !== null &&
    sourceParts.hour * 60 + sourceParts.minute >= WORK_START &&
    sourceParts.hour * 60 + sourceParts.minute < WORK_END

  const rows = useMemo(() => {
    if (!instant) return []
    const sourceOffset = offsetMs(instant, source)
    return targets.map((zone) => {
      const local = partsInZone(instant, zone)
      const minutes = local.hour * 60 + local.minute
      const working = minutes >= WORK_START && minutes < WORK_END
      const diffMin = (offsetMs(instant, zone) - sourceOffset) / 60_000
      const overlapStart = Math.max(WORK_START, WORK_START - diffMin)
      const overlapEnd = Math.min(WORK_END, WORK_END - diffMin)
      const hasOverlap = overlapEnd > overlapStart
      return {
        zone,
        time: `${pad(local.hour)}:${pad(local.minute)}`,
        date: dateLabel(instant, zone),
        offset: offsetLabel(instant, zone),
        working,
        hasOverlap,
        overlapTheirs: hasOverlap ? `${clockFromMinutes(overlapStart + diffMin)}–${clockFromMinutes(overlapEnd + diffMin)}` : '',
        overlapYours: hasOverlap ? `${clockFromMinutes(overlapStart)}–${clockFromMinutes(overlapEnd)}` : '',
      }
    })
  }, [instant, source, targets])

  const cityOf = (zone: string) =>
    zoneOptions.find((option) => option.zone === zone)?.city ?? prettyZone(zone)

  const addTarget = () => {
    const used = new Set([source, ...targets])
    const next = zoneOptions.find((option) => !used.has(option.zone))
    if (next && targets.length < 5) setTargets((prev) => [...prev, next.zone])
  }

  const updateTarget = (index: number, zone: string) => {
    setTargets((prev) => prev.map((item, i) => (i === index ? zone : item)))
  }

  const removeTarget = (index: number) => {
    setTargets((prev) => (prev.length > 2 ? prev.filter((_, i) => i !== index) : prev))
  }

  return (
    <div className="tool-panel ui-card">
      <form className="tool-form" onSubmit={(event) => event.preventDefault()}>
        <Select
          id="tz-source"
          label="Your city or time zone"
          value={source}
          onChange={(event) => {
            const next = event.target.value
            setSource(next)
            setTargets((prev) => prev.filter((zone) => zone !== next))
          }}
          containerClassName="tool-field-wide"
        >
          {zoneOptions.map((option) => (
            <option key={option.zone} value={option.zone}>
              {option.city} ({option.zone})
            </option>
          ))}
        </Select>
        <Input
          id="tz-date"
          label="Date"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
        />
        <Input
          id="tz-time"
          label="Time"
          type="time"
          value={time}
          onChange={(event) => setTime(event.target.value)}
          hint={
            instant
              ? sourceWorking
                ? 'Inside 9–5 in your city.'
                : 'Outside 9–5 in your city.'
              : undefined
          }
        />
      </form>

      {!instant && (
        <p className="tool-error" role="alert">
          Enter a valid date and time.
        </p>
      )}

      {instant && rows.length > 0 && (
        <div className="tool-zones">
          <div className="tool-zones-head">
            <h3 className="tool-subtitle">Other time zones</h3>
            <span className="tool-note">2 to 5 cities</span>
          </div>
          <div className="tool-zone-grid">
            {rows.map((row, index) => (
              <article
                key={`${row.zone}-${index}`}
                className={`tool-zone-card${row.working ? ' is-working' : ''}`}
              >
                <div className="tool-zone-head">
                  <Select
                    aria-label={`Other time zone ${index + 1}`}
                    value={row.zone}
                    onChange={(event) => updateTarget(index, event.target.value)}
                    containerClassName="tool-zone-select"
                  >
                    {zoneOptions.map((option) => (
                      <option
                        key={option.zone}
                        value={option.zone}
                        disabled={
                          option.zone === source ||
                          (option.zone !== row.zone && targets.includes(option.zone))
                        }
                      >
                        {option.city}
                      </option>
                    ))}
                  </Select>
                  <button
                    type="button"
                    className="tool-zone-remove"
                    aria-label={`Remove ${cityOf(row.zone)}`}
                    disabled={targets.length <= 2}
                    onClick={() => removeTarget(index)}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                </div>
                <p className="tool-zone-city">{cityOf(row.zone)}</p>
                <p className="tool-zone-time">{row.time}</p>
                <p className="tool-zone-date">
                  {row.date} · {row.offset}
                </p>
                <p className={`tool-zone-status${row.working ? ' is-on' : ''}`}>
                  {row.working ? 'Inside 9–5 there' : 'Outside 9–5 there'}
                </p>
                {row.hasOverlap ? (
                  <p className="tool-zone-overlap">
                    Shared 9–5: {row.overlapTheirs} there · {row.overlapYours} your time
                  </p>
                ) : (
                  <p className="tool-zone-overlap is-off">No shared 9–5 hours.</p>
                )}
              </article>
            ))}
          </div>
          <div>
            <Button
              variant="secondary"
              size="sm"
              icon={<Plus size={15} aria-hidden="true" />}
              disabled={targets.length >= 5}
              onClick={addTarget}
            >
              {targets.length >= 5 ? 'Up to 5 cities' : 'Add a city'}
            </Button>
          </div>
        </div>
      )}

      <p className="tool-note">
        Times use your browser’s time zone data, so daylight saving is handled for the date you
        choose.
      </p>
    </div>
  )
}
