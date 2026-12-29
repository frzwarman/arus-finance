import { Tags } from 'lucide-react'
import { Money } from '@/components/money'
import { IconTile } from '@/components/ui/tile'
import type { Category } from '@/types/database'
import { categoryFill, categoryVisual } from './visual'

/**
 * One category in a "where the money went" list (Home and Reports). The
 * row names its category, so the bar colour is decoration and never the only
 * way to tell two rows apart.
 */
export function SpendRow({
  name,
  total,
  share,
  category,
}: {
  name: string
  total: number
  /** Whole-number percentage of the list's total. */
  share: number
  category: Category | undefined
}) {
  const visual = category ? categoryVisual(category) : null
  return (
    <li className="flex items-center gap-3">
      <IconTile icon={visual?.icon ?? Tags} tone={visual?.tone ?? 'slate'} color={visual?.color} size="sm" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-ink truncate text-sm font-bold">{name}</span>
          <Money value={total} className="text-ink shrink-0 text-sm font-bold" />
        </div>
        <div className="mt-1.5 flex items-center gap-2">
          <span className="bg-surface-sunken h-1.5 flex-1 overflow-hidden rounded-full" aria-hidden>
            <span
              className="animate-fill block h-full rounded-full"
              style={{
                transform: `translateX(${Math.max(share, 2) - 100}%)`,
                background: category ? categoryFill(category) : 'var(--color-pop-slate)',
              }}
            />
          </span>
          <span className="text-ink-soft tnum w-9 shrink-0 text-right text-xs font-semibold">{share}%</span>
        </div>
      </div>
    </li>
  )
}
