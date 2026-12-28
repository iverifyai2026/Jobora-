import type { ReactNode } from 'react'

type ChipProps = {
  tone?: 'neutral' | 'accent'
  icon?: ReactNode
  children: ReactNode
  /** Turns the chip into a toggle or a menu trigger. */
  onClick?: () => void
  pressed?: boolean
  active?: boolean
  className?: string
  title?: string
}

/** Pill badge. Use `onClick` for a toggle or a trigger. */
export default function Chip({
  tone = 'neutral',
  icon,
  children,
  onClick,
  pressed,
  active = false,
  className = '',
  title,
}: ChipProps) {
  const classes = [
    'ui-chip',
    tone === 'accent' ? 'ui-chip--accent' : '',
    active ? 'is-active' : '',
    onClick ? 'ui-chip--interactive' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  if (onClick) {
    return (
      <button type="button" className={classes} onClick={onClick} aria-pressed={pressed} title={title}>
        {icon}
        <span className="ui-chip-label">{children}</span>
      </button>
    )
  }

  return (
    <span className={classes} title={title}>
      {icon}
      <span className="ui-chip-label">{children}</span>
    </span>
  )
}
