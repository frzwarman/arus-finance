import { AlertTriangle, type LucideIcon } from 'lucide-react'
import type { ComponentProps, ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { Button } from './button'

export function Skeleton({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      className={cn('bg-surface-sunken animate-pulse rounded-md', className)}
      aria-hidden
      {...props}
    />
  )
}

/** Loading placeholder for a list. Announced as busy so it is not silent. */
export function ListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-2" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-14 w-full" />
      ))}
      <span className="sr-only">Loading</span>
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
    <div className="border-line flex flex-col items-center rounded-[--radius-card] border border-dashed px-6 py-12 text-center">
      <span className="bg-surface-sunken text-ink-faint rounded-full p-3">
        <Icon className="size-5" aria-hidden />
      </span>
      <h3 className="text-ink mt-3 text-sm font-semibold">{title}</h3>
      <p className="text-ink-soft mt-1 max-w-sm text-sm">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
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
      className="border-expense/40 bg-expense-soft rounded-[--radius-card] border px-4 py-5 text-center"
    >
      <AlertTriangle className="text-expense mx-auto size-5" aria-hidden />
      <h3 className="text-ink mt-2 text-sm font-semibold">{title}</h3>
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
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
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
      className="bg-surface-sunken h-2 w-full overflow-hidden rounded-full"
    >
      <div className={cn('h-full rounded-full transition-[width]', fills[tone])} style={{ width: `${clamped}%` }} />
    </div>
  )
}
