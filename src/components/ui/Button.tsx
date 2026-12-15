import type { AnchorHTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import type { HTMLMotionProps } from 'framer-motion'
import { easeOutFast } from './motion'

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
  const reduceMotion = useReducedMotion()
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
      <motion.a
        className={classes}
        href={href}
        whileTap={reduceMotion ? undefined : { scale: 0.98 }}
        transition={easeOutFast}
        {...(anchorProps as unknown as HTMLMotionProps<'a'>)}
      >
        {content}
      </motion.a>
    )
  }

  const buttonProps = rest as ButtonHTMLAttributes<HTMLButtonElement>
  return (
    <motion.button
      type="button"
      className={classes}
      whileTap={buttonProps.disabled || reduceMotion ? undefined : { scale: 0.98 }}
      transition={easeOutFast}
      {...(buttonProps as unknown as HTMLMotionProps<'button'>)}
    >
      {content}
    </motion.button>
  )
}
