import { useState } from 'react'
import { companyLogoUrl } from '../../lib/companyLogos'

type Props = {
  name: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

/** Two initials from a company name, for the monogram fallback. */
function monogram(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  return words
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('')
}

/**
 * The employer's own logo on a light tile, or a monogram tile in the accent
 * palette when the logo is unknown or fails to load.
 */
export default function CompanyLogo({ name, size = 'md', className = '' }: Props) {
  const logo = companyLogoUrl(name)
  const [failed, setFailed] = useState(false)
  const classes = ['company-mark', `company-mark--${size}`, className].filter(Boolean).join(' ')

  if (!logo || failed) {
    return (
      <span className={`${classes} company-mark--monogram`} aria-hidden="true">
        {monogram(name)}
      </span>
    )
  }

  return (
    <span className={`${classes} company-mark--image`} aria-hidden="true">
      <img src={logo} alt="" width={24} height={24} decoding="async" onError={() => setFailed(true)} />
    </span>
  )
}
