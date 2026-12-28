import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'

type Props = {
  onClose: () => void
  children: ReactNode
  /** Accessible name when there is no visible title id. */
  label?: string
  /** Id of the visible title element. */
  labelledBy?: string
  size?: 'sm' | 'md' | 'lg'
  /** No inner padding: the content supplies its own head, body and foot. */
  flush?: boolean
  className?: string
  closeLabel?: string
}

/** Centered dialog panel. Closes on Escape, on the backdrop and on the X. */
export default function Modal({
  onClose,
  children,
  label,
  labelledBy,
  size = 'md',
  flush = false,
  className = '',
  closeLabel = 'Close',
}: Props) {
  const dialogRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onCloseRef.current()
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    dialogRef.current?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [])

  const classes = ['ui-modal', `ui-modal--${size}`, flush ? 'ui-modal--flush' : '', className].filter(Boolean).join(' ')

  return createPortal(
    <div
      className="ui-modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        ref={dialogRef}
        className={classes}
        role="dialog"
        aria-modal="true"
        aria-label={labelledBy ? undefined : label}
        aria-labelledby={labelledBy}
        tabIndex={-1}
      >
        <button type="button" className="ui-btn ui-btn--ghost ui-btn--sm ui-modal-close" onClick={onClose} aria-label={closeLabel}>
          <X size={18} aria-hidden="true" />
        </button>
        {children}
      </div>
    </div>,
    document.body,
  )
}
