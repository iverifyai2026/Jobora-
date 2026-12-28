import type { ReactNode } from 'react'

type Props = {
  icon?: ReactNode
  title?: string
  children?: ReactNode
  tone?: 'default' | 'error'
  className?: string
  role?: 'status' | 'alert'
}

/** Empty, error or no-result panel shared by the job board, the list and the blog. */
export default function EmptyState({ icon, title, children, tone = 'default', className = '', role }: Props) {
  return (
    <div
      className={`ui-state${tone === 'error' ? ' ui-state--error' : ''}${className ? ` ${className}` : ''}`}
      role={role ?? (tone === 'error' ? 'alert' : 'status')}
    >
      {icon && (
        <span className="ui-state-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {title && <p className="ui-state-title">{title}</p>}
      {children && <p className="ui-state-text">{children}</p>}
    </div>
  )
}
