import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react'

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

type Shared = {
  variant?: Variant
  size?: Size
  block?: boolean
  icon?: ReactNode
  iconAfter?: ReactNode
  className?: string
  children?: ReactNode
}

type ButtonAsButton = Shared & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> & { href?: undefined }
type ButtonAsLink = Shared & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children'> & { href: string }

export type ButtonProps = ButtonAsButton | ButtonAsLink

/** One button for every action: pill shape, accent glow on hover and focus. */
export default function Button({
  variant = 'secondary',
  size = 'md',
  block = false,
  icon,
  iconAfter,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    'ui-btn',
    `ui-btn--${variant}`,
    `ui-btn--${size}`,
    block ? 'ui-btn--block' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  const content = (
    <>
      {icon}
      {children !== undefined && children !== null && <span className="ui-btn-label">{children}</span>}
      {iconAfter}
    </>
  )

  if (typeof (rest as ButtonAsLink).href === 'string') {
    const { href, ...anchorProps } = rest as ButtonAsLink
    return (
      <a className={classes} href={href} {...anchorProps}>
        {content}
      </a>
    )
  }

  return (
    <button type="button" className={classes} {...(rest as ButtonHTMLAttributes<HTMLButtonElement>)}>
      {content}
    </button>
  )
}
