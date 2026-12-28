import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import type { Transition } from 'framer-motion'

/** Shared 200ms ease-out transition for hover and press feedback. */
export const easeOutFast: Transition = { duration: 0.2, ease: 'easeOut' }

/** Spring slide-in for the job detail panel over the map. */
export const panelSpring: Transition = { type: 'spring', stiffness: 320, damping: 30, mass: 0.7 }

const groupVariants = { hidden: {}, show: {} }

const itemVariants = {
  hidden: { opacity: 0, y: 10 },
  show: (index: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.2, ease: 'easeOut', delay: Math.min(index, 8) * 0.035 },
  }),
}

type GroupProps = {
  as?: 'div' | 'section'
  className?: string
  children: ReactNode
  'aria-label'?: string
}

/**
 * A list wrapper that plays a staggered card entrance once on mount.
 * MotionConfig reducedMotion="user" disables the slide for visitors who ask
 * for less motion; the cards then fade in only.
 */
export function StaggerGroup({ as = 'div', className = '', children, ...rest }: GroupProps) {
  const Comp = as === 'section' ? motion.section : motion.div
  return (
    <Comp className={className} variants={groupVariants} initial="hidden" animate="show" {...rest}>
      {children}
    </Comp>
  )
}

type ItemProps = {
  index?: number
  className?: string
  children: ReactNode
}

/** One card inside a StaggerGroup. The delay stops growing after the eighth card. */
export function StaggerItem({ index = 0, className = '', children }: ItemProps) {
  return (
    <motion.div
      className={`stagger-item${className ? ` ${className}` : ''}`}
      custom={index}
      variants={itemVariants}
    >
      {children}
    </motion.div>
  )
}
