import { TYPE_META } from '@/components/money'
import { formatDate } from '@/lib/dates'
import { formatIDR, toMoney } from '@/lib/money'
import type { AuditEvent, Transaction, TransactionType } from '@/types/database'

const and = new Intl.ListFormat('en')

/** One line of the trail as a sentence: who did it, and what stood there before. */
export function tell(event: AuditEvent, who: string, nameOf: (id: string) => string | undefined): string {
  if (event.action === 'insert') return `${who} added this`
  if (event.action === 'delete') return `${who} deleted this`

  const words = (v: unknown) => (v ? `“${String(v)}”` : 'nothing')
  const named = (v: unknown) => (v ? (nameOf(String(v)) ?? 'one that is gone') : 'none')
  const fields: [keyof Transaction, string, (v: unknown) => string][] = [
    ['amount', 'amount', (v) => formatIDR(toMoney(v as number))],
    ['type', 'type', (v) => TYPE_META[v as TransactionType].label.toLowerCase()],
    ['occurred_on', 'date', (v) => formatDate(String(v))],
    ['account_id', 'account', named],
    ['transfer_account_id', 'receiving account', named],
    ['category_id', 'category', named],
    ['payee', 'payee', words],
    ['note', 'note', words],
  ]
  // The trigger stores both rows whole, so what differs is what was changed.
  const before = (event.before ?? {}) as Record<string, unknown>
  const after = (event.after ?? {}) as Record<string, unknown>
  const changes = fields
    .filter(([key]) => (before[key] ?? null) !== (after[key] ?? null))
    .map(([key, label, show]) => `the ${label} from ${show(before[key])} to ${show(after[key])}`)
  return changes.length > 0 ? `${who} changed ${and.format(changes)}` : `${who} saved this without changing it`
}
