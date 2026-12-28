type Props = {
  className?: string
}

/** The Jobora mark: a dark tile with a light ring and centre dot. */
export default function BrandMark({ className = '' }: Props) {
  return (
    <svg
      className={className ? `brand-mark-svg ${className}` : 'brand-mark-svg'}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="64" height="64" rx="14" fill="#07090a" />
      <circle cx="32" cy="32" r="14" fill="none" stroke="#F4F6F5" strokeWidth="7" />
      <circle cx="32" cy="32" r="4.5" fill="#F4F6F5" />
    </svg>
  )
}
