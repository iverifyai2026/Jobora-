import { useMemo, useState } from 'react'
import { Input, Select } from '../ui'

type Period = 'hourly' | 'weekly' | 'monthly' | 'annual'

const PERIODS: { value: Period; label: string }[] = [
  { value: 'hourly', label: 'Per hour' },
  { value: 'weekly', label: 'Per week' },
  { value: 'monthly', label: 'Per month' },
  { value: 'annual', label: 'Per year' },
]

function toNumber(value: string): number {
  return Number(value.replace(/,/g, '').trim())
}

function money(value: number, symbol: string): string {
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)
  return `${symbol}${formatted}`
}

/** Salary converter: one pay rate in, every common period out. */
export default function SalaryConverter() {
  const [amount, setAmount] = useState('25')
  const [period, setPeriod] = useState<Period>('hourly')
  const [hours, setHours] = useState('40')
  const [weeks, setWeeks] = useState('52')
  const [symbol, setSymbol] = useState('$')

  const result = useMemo(() => {
    const value = toNumber(amount)
    const perWeek = toNumber(hours)
    const perYear = toNumber(weeks)
    if (!Number.isFinite(value) || value < 0) return { error: 'Enter an amount of 0 or more.' }
    if (!Number.isFinite(perWeek) || perWeek <= 0 || perWeek > 168) {
      return { error: 'Enter hours per week between 1 and 168.' }
    }
    if (!Number.isFinite(perYear) || perYear <= 0 || perYear > 52) {
      return { error: 'Enter weeks per year between 1 and 52.' }
    }

    const annual =
      period === 'hourly'
        ? value * perWeek * perYear
        : period === 'weekly'
          ? value * perYear
          : period === 'monthly'
            ? value * 12
            : value
    const hourly = annual / (perWeek * perYear)
    const daily = (hourly * perWeek) / 5
    const weekly = annual / perYear
    const monthly = annual / 12
    const unit = symbol.trim() || ''
    return {
      values: [
        { label: 'Hourly', value: hourly },
        { label: 'Daily', value: daily },
        { label: 'Weekly', value: weekly },
        { label: 'Monthly', value: monthly },
        { label: 'Annual', value: annual, primary: true },
      ].map((row) => ({ ...row, text: money(row.value, unit) })),
    }
  }, [amount, period, hours, weeks, symbol])

  return (
    <div className="tool-panel ui-card">
      <form className="tool-form" onSubmit={(event) => event.preventDefault()}>
        <Input
          id="salary-amount"
          label="Amount"
          type="number"
          inputMode="decimal"
          min="0"
          step="any"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
        <Select
          id="salary-period"
          label="Period"
          value={period}
          onChange={(event) => setPeriod(event.target.value as Period)}
        >
          {PERIODS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        <Input
          id="salary-hours"
          label="Hours per week"
          type="number"
          inputMode="decimal"
          min="1"
          max="168"
          step="any"
          value={hours}
          onChange={(event) => setHours(event.target.value)}
        />
        <Input
          id="salary-weeks"
          label="Weeks per year"
          type="number"
          inputMode="decimal"
          min="1"
          max="52"
          step="any"
          value={weeks}
          onChange={(event) => setWeeks(event.target.value)}
        />
        <Input
          id="salary-symbol"
          label="Currency symbol"
          type="text"
          maxLength={3}
          value={symbol}
          onChange={(event) => setSymbol(event.target.value)}
          containerClassName="tool-field-wide"
          hint="For example $, €, £ or ¥."
        />
      </form>

      {'error' in result && result.error ? (
        <p className="tool-error" role="alert">
          {result.error}
        </p>
      ) : (
        <div className="tool-results" aria-live="polite">
          {result.values?.map((row) => (
            <div
              key={row.label}
              className={`tool-result${row.primary ? ' tool-result--primary' : ''}`}
            >
              <span className="tool-result-label">{row.label}</span>
              <strong className="tool-result-value">{row.text}</strong>
            </div>
          ))}
        </div>
      )}

      <p className="tool-note">
        Gross pay before tax. A day uses hours per week divided by five.
      </p>
    </div>
  )
}
