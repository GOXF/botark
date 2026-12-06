import type { ButtonHTMLAttributes, Ref } from 'react'
import { cn } from '@/lib/cn'

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible label; also used as the native tooltip. */
  label: string
  /** Optional shortcut appended to the tooltip, e.g. "⌘K". */
  shortcut?: string
  active?: boolean
  size?: 'sm' | 'md'
  /** 36px white tile with a 1px line + xs shadow (BoardUI icon-button). */
  round?: boolean
  ref?: Ref<HTMLButtonElement>
}

export function IconButton({
  label,
  shortcut,
  active = false,
  size = 'md',
  round = false,
  className,
  children,
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={active || undefined}
      className={cn(
        'no-drag press-icon inline-flex shrink-0 items-center justify-center text-ink-muted',
        'hover:bg-hover hover:text-ink-secondary disabled:pointer-events-none disabled:opacity-60',
        round
          ? 'size-9 rounded-xl border border-line-strong bg-surface text-ink shadow-soft hover:border-line-hover hover:bg-surface-hover hover:text-ink [&_svg]:size-[18px]'
          : size === 'sm'
            ? 'size-7 rounded-md [&_svg]:size-4'
            : 'size-8 rounded-lg [&_svg]:size-[18px]',
        active && 'bg-active text-ink hover:bg-active hover:text-ink',
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}
