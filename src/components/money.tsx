import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, type LucideIcon } from 'lucide-react'
import { animate, useReducedMotion } from 'motion/react'
import { useLayoutEffect, useRef } from 'react'
import { formatCompact, formatIDR, formatSigned, toMoney } from '@/lib/money'
import { cn } from '@/lib/utils'
import type { TransactionType } from '@/types/database'

/**
 * Financial meaning is carried three ways at once: an icon, an explicit sign
 * or word, and colour. Colour is never the only signal (WCAG 1.4.1).
 */
export const TYPE_META: Record<
  TransactionType,
  { label: string; icon: LucideIcon; text: string; tone: 'income' | 'expense' | 'transfer' }
> = {
  income: { label: 'Income', icon: ArrowDownLeft, text: 'text-income', tone: 'income' },
  expense: { label: 'Expense', icon: ArrowUpRight, text: 'text-expense', tone: 'expense' },
  transfer: { label: 'Transfer', icon: ArrowLeftRight, text: 'text-transfer', tone: 'transfer' },
}

/** A plain rupiah figure, tabular so columns line up. */
export function Money({
  value,
  className,
  compact,
}: {
  value: number | string
  className?: string
  compact?: boolean
}) {
  const amount = toMoney(value)
  return (
    <span className={cn('tnum', className)}>
      {compact ? `Rp${formatCompact(amount)}` : formatIDR(amount)}
    </span>
  )
}

/**
 * A rupiah figure that runs to its next value instead of jumping there, in
 * step with the river (--swell in index.css). Writes the text straight into
 * the node, so React does not render sixty times a second.
 */
export function RunningMoney({
  value,
  from = value,
  onDone,
  className,
}: {
  value: number
  /** Where the first run starts; it starts at the value itself without it. */
  from?: number
  onDone?: () => void
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const shown = useRef(from)
  const still = useReducedMotion()

  useLayoutEffect(() => {
    const node = ref.current!
    const show = (amount: number) => {
      shown.current = amount
      node.textContent = formatIDR(Math.round(amount))
    }
    if (still || shown.current === value) return show(value)
    show(shown.current)
    const run = animate(shown.current, value, { duration: 1.1, ease: [0.45, 0, 0.2, 1], onUpdate: show, onComplete: onDone })
    return () => run.stop()
  }, [value, still, onDone])

  return (
    <span ref={ref} className={cn('tnum', className)}>
      {formatIDR(value)}
    </span>
  )
}

/** A signed rupiah figure: always +Rp… or −Rp…, never colour alone. */
export function SignedMoney({ value, className }: { value: number | string; className?: string }) {
  const amount = toMoney(value)
  return (
    <span
      className={cn('tnum font-medium', amount < 0 ? 'text-expense' : 'text-income', className)}
    >
      {formatSigned(amount)}
    </span>
  )
}

/** An amount shown in the context of a transaction type. */
export function TypedAmount({
  type,
  amount,
  className,
}: {
  type: TransactionType
  amount: number | string
  className?: string
}) {
  const meta = TYPE_META[type]
  const prefix = type === 'income' ? '+' : type === 'expense' ? '−' : ''
  return (
    <span className={cn('tnum font-semibold', meta.text, className)}>
      <span className="sr-only">{meta.label}: </span>
      {prefix}
      {formatIDR(toMoney(amount))}
    </span>
  )
}
