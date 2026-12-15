import type { ButtonHTMLAttributes } from 'react'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  loading?: boolean
  variant?: 'primary' | 'secondary'
}

export function Button({
  loading,
  variant = 'primary',
  disabled,
  children,
  className = '',
  ...props
}: ButtonProps) {
  const styles =
    variant === 'primary'
      ? 'bg-accent text-on-accent hover:bg-accent-hover'
      : 'border border-line-strong bg-card text-ink hover:bg-soft'

  return (
    <button
      disabled={disabled || loading}
      className={`flex h-12 w-full items-center justify-center rounded-xl px-4 text-base font-semibold transition disabled:opacity-60 ${styles} ${className}`}
      {...props}
    >
      {loading ? 'Aguarde...' : children}
    </button>
  )
}
