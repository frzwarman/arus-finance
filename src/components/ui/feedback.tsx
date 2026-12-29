import { AlertTriangle, type LucideIcon } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Button } from './button'

export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('skeleton rounded-md', className)} aria-hidden {...props} />
}

/**
 * Loading placeholder for a list. The rows are the shape of the rows that
 * replace them -- leading icon, a title over a detail line, an amount on the
 * right -- so the layout does not jump when the data lands. The widths cycle
 * so a list of them does not read as a barcode.
 */
const ROW_WIDTHS = ['w-2/5', 'w-1/3', 'w-1/2', 'w-[30%]']

export function ListSkeleton({ rows = 4, lead = true }: { rows?: number; lead?: boolean }) {
  return (
    <div className="divide-line divide-y" role="status" aria-label="Loading">
      <span className="sr-only">Loading</span>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 py-3">
          {/* Matches the size-11 icon tile the real rows lead with. */}
          {lead ? <Skeleton className="rounded-tile size-11 shrink-0" /> : null}
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className={cn('h-3.5', ROW_WIDTHS[i % ROW_WIDTHS.length])} />
            <Skeleton className="h-3 w-1/5" />
          </div>
          <Skeleton className="h-3.5 w-16 shrink-0 sm:w-24" />
        </div>
      ))}
    </div>
  )
}

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
}: {
  icon: LucideIcon
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <span className="bg-accent-soft text-accent-ink grid size-16 rotate-[-6deg] place-items-center rounded-[1.25rem]">
        <Icon className="size-7" aria-hidden />
      </span>
      <h3 className="text-ink mt-4 text-base font-bold">{title}</h3>
      <p className="text-ink-soft mt-1 max-w-sm text-sm">{body}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  )
}

/** Every failed read gets one of these, and every one of them can retry. */
export function ErrorState({
  title = 'Could not load this',
  message,
  onRetry,
}: {
  title?: string
  message: string
  onRetry?: () => void
}) {
  return (
    <div
      role="alert"
      className="border-expense/30 bg-expense-soft rounded-card border px-4 py-5 text-center"
    >
      <AlertTriangle className="text-expense mx-auto size-5" aria-hidden />
      <h3 className="text-ink mt-2 text-sm font-bold">{title}</h3>
      <p className="text-ink-soft mt-1 text-sm">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  )
}

export function Badge({
  tone = 'neutral',
  className,
  ...props
}: ComponentProps<'span'> & { tone?: 'neutral' | 'accent' | 'income' | 'expense' | 'transfer' | 'warn' }) {
  const tones = {
    neutral: 'bg-surface-sunken text-ink-soft',
    accent: 'bg-accent-soft text-accent-ink',
    income: 'bg-income-soft text-income',
    expense: 'bg-expense-soft text-expense',
    transfer: 'bg-transfer-soft text-transfer',
    warn: 'bg-warn-soft text-warn',
  }
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold',
        tones[tone],
        className,
      )}
      {...props}
    />
  )
}

/**
 * Progress bar. The percentage is also written out in text next to every use,
 * so the bar is decoration rather than the only carrier of meaning.
 */
export function ProgressBar({
  value,
  tone = 'accent',
  label,
}: {
  value: number
  tone?: 'accent' | 'warn' | 'expense'
  label: string
}) {
  const clamped = Math.max(0, Math.min(100, value))
  const fills = { accent: 'bg-accent', warn: 'bg-warn', expense: 'bg-expense' }
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className="bg-surface-sunken h-2.5 w-full overflow-hidden rounded-full"
    >
      <div
        className={cn('animate-fill h-full rounded-full transition-transform duration-500 ease-swift', fills[tone])}
        style={{ transform: `translateX(${clamped - 100}%)` }}
      />
    </div>
  )
}
