import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'

type FieldCommon = {
  label?: string
  hint?: string
  error?: string
  icon?: ReactNode
  trailing?: ReactNode
  containerClassName?: string
}

type InputProps = InputHTMLAttributes<HTMLInputElement> & FieldCommon & { pill?: boolean }

export function Input({
  label,
  hint,
  error,
  icon,
  trailing,
  containerClassName = '',
  id,
  className = '',
  pill = false,
  ...rest
}: InputProps) {
  const errorId = error && id ? `${id}-error` : undefined
  const hintId = hint && id ? `${id}-hint` : undefined
  const invalid = error ? true : rest['aria-invalid']

  return (
    <div className={`ui-field${error ? ' has-error' : ''}${containerClassName ? ` ${containerClassName}` : ''}`}>
      {label && <label htmlFor={id}>{label}</label>}
      <div className={`ui-input${pill ? ' ui-input--pill' : ''}`}>
        {icon && (
          <span className="ui-input-icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <input
          {...rest}
          id={id}
          className={className}
          aria-invalid={invalid}
          aria-describedby={rest['aria-describedby'] ?? errorId ?? hintId}
        />
        {trailing && <span className="ui-input-trailing">{trailing}</span>}
      </div>
      {error && (
        <p className="ui-field-error" id={errorId} role="alert">
          {error}
        </p>
      )}
      {!error && hint && (
        <p className="ui-field-hint" id={hintId}>
          {hint}
        </p>
      )}
    </div>
  )
}

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & FieldCommon

export function Select({
  label,
  hint,
  error,
  containerClassName = '',
  id,
  className = '',
  children,
  ...rest
}: SelectProps) {
  const errorId = error && id ? `${id}-error` : undefined
  const hintId = hint && id ? `${id}-hint` : undefined

  return (
    <div className={`ui-field${error ? ' has-error' : ''}${containerClassName ? ` ${containerClassName}` : ''}`}>
      {label && <label htmlFor={id}>{label}</label>}
      <div className="ui-input ui-input--select">
        <select
          {...rest}
          id={id}
          className={className}
          aria-invalid={error ? true : rest['aria-invalid']}
          aria-describedby={rest['aria-describedby'] ?? errorId ?? hintId}
        >
          {children}
        </select>
      </div>
      {error && (
        <p className="ui-field-error" id={errorId} role="alert">
          {error}
        </p>
      )}
      {!error && hint && (
        <p className="ui-field-hint" id={hintId}>
          {hint}
        </p>
      )}
    </div>
  )
}

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement> & FieldCommon

export function Textarea({
  label,
  hint,
  error,
  containerClassName = '',
  id,
  className = '',
  ...rest
}: TextareaProps) {
  const errorId = error && id ? `${id}-error` : undefined
  const hintId = hint && id ? `${id}-hint` : undefined

  return (
    <div className={`ui-field${error ? ' has-error' : ''}${containerClassName ? ` ${containerClassName}` : ''}`}>
      {label && <label htmlFor={id}>{label}</label>}
      <div className="ui-input ui-input--area">
        <textarea
          {...rest}
          id={id}
          className={className}
          aria-invalid={error ? true : rest['aria-invalid']}
          aria-describedby={rest['aria-describedby'] ?? errorId ?? hintId}
        />
      </div>
      {error && (
        <p className="ui-field-error" id={errorId} role="alert">
          {error}
        </p>
      )}
      {!error && hint && (
        <p className="ui-field-hint" id={hintId}>
          {hint}
        </p>
      )}
    </div>
  )
}

export default Input
