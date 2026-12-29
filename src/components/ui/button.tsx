import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import { Loader2 } from 'lucide-react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/utils'

/** A 36px control that still gives a finger 44px to hit. */
export const REACH = 'relative before:absolute before:-inset-1'

const button = cva(
  'inline-flex items-center justify-center gap-2 rounded-full font-bold ' +
    'transition-[background-color,color,transform,box-shadow] duration-150 ease-swift ' +
    'select-none whitespace-nowrap active:scale-[0.97] ' +
    'disabled:pointer-events-none disabled:opacity-50 ' +
    "[&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        primary: 'bg-accent-strong text-on-accent shadow-pop hover:brightness-110',
        secondary: 'bg-surface-raised text-ink border border-line-strong hover:bg-surface-sunken',
        soft: 'bg-accent-soft text-accent-ink hover:brightness-[0.97] dark:hover:brightness-110',
        ghost: 'text-ink-soft hover:bg-surface-sunken hover:text-ink',
        danger: 'bg-expense text-white hover:brightness-110 dark:text-surface',
        link: 'text-accent-ink underline underline-offset-4 hover:text-accent-strong',
      },
      size: {
        sm: `h-9 px-4 text-sm ${REACH}`,
        md: 'h-11 px-5 text-sm',
        lg: 'h-12 px-6 text-base',
        icon: 'size-11 p-0',
        iconSm: `size-9 shrink-0 p-0 ${REACH}`,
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
