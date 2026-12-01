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
      ? 'bg-zinc-900 text-white hover:bg-zinc-800'
      : 'border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50'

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
