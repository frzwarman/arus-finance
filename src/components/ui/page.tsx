import { ArrowDownLeft, ArrowUpRight, Scale, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Money } from '@/components/money'
import { cn } from '@/lib/utils'
import { REACH } from './button'
import { Skeleton } from './feedback'

/**
 * Every page opens the same way: a big title, one line of context, and the
 * page's actions on the right. One component so they stop drifting apart.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: ReactNode
  actions?: ReactNode
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-ink text-[1.75rem] leading-tight">{title}</h1>
        {subtitle ? <p className="text-ink-soft mt-1 text-sm">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  )
}

const STAT_META: Record<'income' | 'expense' | 'net', { icon: LucideIcon; tile: string }> = {
  income: { icon: ArrowDownLeft, tile: 'bg-income-soft text-income' },
  expense: { icon: ArrowUpRight, tile: 'bg-expense-soft text-expense' },
  net: { icon: Scale, tile: 'bg-transfer-soft text-transfer' },
}

/**
 * The money-in / money-out / net used across pages: a sum to read down on a
 * phone, where three tiles cut long amounts, one strip on wider screens. The figure stays in
 * ink (amounts are text, not decoration); the tile and the sign carry the
 * meaning, and net always shows its sign so a deficit is never colour alone.
 */
export function StatTiles({
  income,
  expense,
  loading,
  className,
}: {
  income: number | undefined
  expense: number | undefined
  loading?: boolean
  className?: string
}) {
  const net = income !== undefined && expense !== undefined ? income - expense : undefined
  const items = [
    { key: 'income' as const, label: 'Income', value: income, sign: '+' },
    { key: 'expense' as const, label: 'Expense', value: expense, sign: '−' },
    {
      key: 'net' as const,
      label: 'Net',
      value: net === undefined ? undefined : Math.abs(net),
      sign: net === undefined || net === 0 ? '' : net > 0 ? '+' : '−',
    },
  ]
  return (
    <div
      className={cn(
        'panel divide-line grid divide-y rounded-tile border md:grid-cols-3 md:divide-x md:divide-y-0',
        className,
      )}
    >
      {items.map(({ key, label, value, sign }) => {
        const meta = STAT_META[key]
        return (
          <div key={key} className="flex min-w-0 items-center gap-3 px-4 py-1.5 md:py-3">
            <span className={cn('grid size-7 shrink-0 place-items-center rounded-lg', meta.tile)} aria-hidden>
              <meta.icon className="size-4" strokeWidth={2.6} />
            </span>
            <div className="flex min-w-0 flex-1 items-center justify-between gap-3 md:block">
              <p className="text-ink-soft text-xs font-semibold">{label}</p>
              {loading || value === undefined ? (
                <Skeleton className="h-4 w-24 md:mt-1" />
              ) : (
                <p
                  className={cn(
                    'text-ink tnum text-sm leading-tight font-extrabold md:text-base',
                    key === 'net' && sign === '−' && 'text-expense',
                  )}
                >
                  {sign}
                  <Money value={value} />
                </p>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/**
 * A row of pills where exactly one is chosen: filters and small pickers.
 * Toggle buttons (aria-pressed) inside a labelled group: Tab moves between
 * them and the pressed one is announced.
 */
export function ChipGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string
  value: T
  options: { value: T; label: string; icon?: LucideIcon }[]
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn('flex flex-wrap gap-2', className)}>
      {options.map((option) => {
        const selected = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(option.value)}
            className={cn(
              REACH,
              'pressable inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-bold transition-colors',
              selected
                ? 'bg-ink border-ink text-surface'
                : 'border-line-strong bg-surface-raised text-ink-soft hover:text-ink',
            )}
          >
            {option.icon ? <option.icon className="size-4" aria-hidden /> : null}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
