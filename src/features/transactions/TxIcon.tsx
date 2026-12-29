import type { CSSProperties } from 'react'
import { TYPE_META } from '@/components/money'
import { Avatar } from '@/components/ui/avatar'
import { IconTile } from '@/components/ui/tile'
import { categoryVisual } from '@/features/categories/visual'
import type { Person } from '@/features/workspaces/api'
import { cn } from '@/lib/utils'
import type { Category, Transaction } from '@/types/database'

/** A member of a shared workspace, small and round, always in their own colour. */
export function Face({ person, className }: { person: Person; className?: string }) {
  return (
    <Avatar
      src={person.avatarUrl}
      name={person.firstName}
      className={cn('text-surface-raised size-6 bg-[color-mix(in_oklab,var(--face),var(--color-ink)_8%)] font-bold', className)}
      style={{ '--face': `var(--color-pop-${person.tone})` } as CSSProperties}
    />
  )
}

/**
 * A transaction's lead tile: its category, or the transfer / type icon. In a
 * shared workspace the face of whoever wrote it down sits on the corner.
 */
export function TxIcon({
  tx,
  category,
  by,
  dense,
}: {
  tx: Transaction
  category: Category | undefined
  by?: Person
  /** From lg: a smaller tile without the face, for a list that gives people their own column. */
  dense?: boolean
}) {
  const meta = TYPE_META[tx.type]
  const { icon, tone, color } =
    tx.type === 'transfer' || !category
      ? { icon: meta.icon, tone: tx.type === 'income' ? 'mint' : tx.type === 'transfer' ? 'sky' : 'coral', color: null } as const
      : categoryVisual(category)
  return (
    <span className="relative shrink-0">
      <IconTile icon={icon} tone={tone} color={color} className={cn(dense && 'lg:size-9')} />
      {by ? (
        <span className={cn(dense && 'lg:hidden')}>
          <Face person={by} className="ring-surface-raised absolute -right-1.5 -bottom-1.5 ring-2" />
          <span className="sr-only">{by.firstName}: </span>
        </span>
      ) : null}
    </span>
  )
}
