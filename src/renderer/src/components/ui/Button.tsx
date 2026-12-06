import type { ButtonHTMLAttributes, Ref } from 'react'
import { cn } from '@/lib/cn'

const VARIANTS = {
  /** One per surface: send, create, save. */
  primary: 'bg-gradient-primary text-white shadow-primary disabled:text-ink-faint disabled:shadow-none',
  /** White, 1px line, xs shadow (BoardUI secondary) — every other action. */
  secondary:
    'border border-line-strong bg-surface text-ink shadow-soft hover:border-line-hover hover:bg-surface-hover active:border-line-active disabled:text-ink-disabled disabled:shadow-none',
  ghost: 'text-ink-secondary hover:bg-hover hover:text-ink disabled:text-ink-disabled',
  danger: 'text-status-error hover:bg-status-error/10 disabled:text-ink-disabled',
  /** Destructive action waiting for a second click (BoardUI danger: solid red gradient). */
  'danger-confirm': 'bg-gradient-danger text-white shadow-primary disabled:text-ink-faint disabled:shadow-none'
} as const

const SIZES = {
  sm: 'h-7 gap-1 rounded-lg px-2.5 text-[12px] [&_svg]:size-3.5',
  md: 'h-9 gap-1.5 rounded-xl px-3 text-[14px] [&_svg]:size-4',
  lg: 'h-10 gap-2 rounded-xl px-4 text-[14px] [&_svg]:size-4'
} as const

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof VARIANTS
  size?: keyof typeof SIZES
  ref?: Ref<HTMLButtonElement>
}

/** BoardUI-style button (rounded-lg/xl, gradient primary); presses to .98. */
export function Button({
  variant = 'secondary',
  size = 'md',
  type = 'button',
  className,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'no-drag press inline-flex shrink-0 items-center justify-center font-medium whitespace-nowrap disabled:pointer-events-none',
        VARIANTS[variant],
        SIZES[size],
        className
      )}
      {...props}
    />
  )
}
