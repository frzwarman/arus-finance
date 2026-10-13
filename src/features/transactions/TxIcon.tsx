import { TYPE_META } from '@/components/money'
import { IconTile } from '@/components/ui/tile'
import { categoryVisual } from '@/features/categories/visual'
import type { Category, Transaction } from '@/types/database'

/** A transaction's lead tile: its category, or the transfer / type icon. */
export function TxIcon({ tx, category }: { tx: Transaction; category: Category | undefined }) {
  if (tx.type === 'transfer' || !category) {
    const meta = TYPE_META[tx.type]
    return (
      <IconTile icon={meta.icon} tone={tx.type === 'income' ? 'mint' : tx.type === 'transfer' ? 'sky' : 'coral'} />
    )
  }
  const visual = categoryVisual(category)
  return <IconTile icon={visual.icon} tone={visual.tone} color={visual.color} />
}
