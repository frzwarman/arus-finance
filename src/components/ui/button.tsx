import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

const button = cva(
  'inline-flex items-center justify-center gap-2 rounded-control font-semibold ' +
    'transition-[background-color,color,transform,box-shadow] duration-200 ease-swift ' +
    'select-none whitespace-nowrap active:scale-[0.97] ' +
    'disabled:pointer-events-none disabled:opacity-50 ' +
    "[&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        primary:
          'bg-accent-strong text-white rounded-full hover:bg-accent hover:-translate-y-0.5 ' +
          'shadow-[0_10px_28px_-10px_var(--color-accent)] dark:text-surface-sunken',
        secondary: 'bg-surface-raised text-ink border border-line hover:bg-surface-sunken',
        ghost: 'text-ink-soft hover:bg-surface-sunken hover:text-ink',
        danger: 'bg-expense text-white rounded-full hover:opacity-90',
        link: 'text-accent-ink underline underline-offset-4 hover:text-accent',
      },
      size: {
        sm: 'h-8 px-3 text-sm',
        md: 'h-10 px-4 text-sm',
        lg: 'h-11 px-5 text-base',
        icon: 'size-10 p-0',
        iconSm: 'size-8 p-0',
      },
    },
    defaultVariants: { variant: 'secondary', size: 'md' },
  },
)

type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof button> & { asChild?: boolean; loading?: boolean }

export function Button({
  className,
  variant,
  size,
  asChild,
  loading,
  disabled,
  children,
  ...props
}: ButtonProps) {
  // Slot accepts exactly one element child, so the spinner can only be added
  // on the real <button>. asChild is used for links, which never load.
  if (asChild) {
    return (
      <Slot className={cn(button({ variant, size }), className)} {...props}>
        {children}
      </Slot>
    )
  }

  // The spinner is laid over the label rather than inserted beside it: a
  // button must not change width the moment it is pressed, and the label has
  // to stay in the accessible name while it is busy.
  return (
    <button
      className={cn(button({ variant, size }), 'relative', className)}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? (
        <span className="absolute inset-0 grid place-items-center" aria-hidden>
          <Loader2 className="size-4 animate-spin" />
        </span>
      ) : null}
      <span
        className={cn(
          'inline-flex items-center justify-center gap-2',
          loading && 'opacity-0',
        )}
      >
        {children}
      </span>
    </button>
  )
}

export { button as buttonVariants }
