import { Download, EllipsisVertical, History, ListOrdered, Pencil, Search, Trash2, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Money, TYPE_META, TypedAmount } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/dialog'
import { Badge, EmptyState, ErrorState, ListSkeleton } from '@/components/ui/feedback'
import {
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/field'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { useMonth } from '@/app/month'
import { useAccounts } from '@/features/accounts/api'
import { useSession, useWorkspace } from '@/features/auth/session'
import { useCategories } from '@/features/categories/api'
import { formatDate, formatTimestamp, monthRange } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import type { Transaction, TransactionType } from '@/types/database'
import {
  PAGE_SIZE,
  SORTS,
  fetchAllTransactions,
  useAuditTrail,
  useDeleteTransaction,
  useTransactionTotals,
  useTransactions,
  type SortKey,
  type TxFilters,
} from './api'
import { exportTransactions } from './export'
import { TransactionForm } from './TransactionForm'

const ANY = '__any__'

export function TransactionsPage() {
  const { active, canWrite } = useWorkspace()
  const { userId } = useSession()
  const { month } = useMonth()
  const workspaceId = active?.id ?? ''
  const range = monthRange(month)

  const [filters, setFilters] = useState<Omit<TxFilters, 'from' | 'to'>>({
    type: null,
    accountId: null,
    categoryId: null,
    search: '',
    sort: 'date_desc',
  })
  const [page, setPage] = useState(0)
  const [editing, setEditing] = useState<Transaction | null>(null)
  const [deleting, setDeleting] = useState<Transaction | null>(null)
  const [auditing, setAuditing] = useState<Transaction | null>(null)
  const [viewing, setViewing] = useState<Transaction | null>(null)
  const [exporting, setExporting] = useState(false)

  const full = useMemo<TxFilters>(
    () => ({ ...filters, from: range.from, to: range.to }),
    [filters, range.from, range.to],
  )

  const accounts = useAccounts(workspaceId, { includeArchived: true })
  const categories = useCategories(workspaceId, { includeArchived: true })
  const list = useTransactions(workspaceId, full, page)
  const totals = useTransactionTotals(workspaceId, full)
  const remove = useDeleteTransaction(workspaceId)

  const accountName = useMemo(
    () => new Map((accounts.data ?? []).map((a) => [a.id, a.name])),
    [accounts.data],
  )
  const categoryName = useMemo(
    () => new Map((categories.data ?? []).map((c) => [c.id, c.name])),
    [categories.data],
  )

  function update(patch: Partial<typeof filters>) {
    setFilters((f) => ({ ...f, ...patch }))
    setPage(0)
  }

  const activeFilterCount =
    (filters.type ? 1 : 0) +
    (filters.accountId ? 1 : 0) +
    (filters.categoryId ? 1 : 0) +
    (filters.search.trim() ? 1 : 0)

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1)

  async function onExport() {
    setExporting(true)
    try {
      // Exports every matching row, not just the page on screen.
      const all = await fetchAllTransactions(workspaceId, full)
      exportTransactions(all, accounts.data ?? [], categories.data ?? [], active?.name ?? 'workspace')
      toast.success(`Exported ${all.length} transaction${all.length === 1 ? '' : 's'}`)
    } catch (err) {
      toast.error(messageFor(err, 'Could not export.'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-ink text-xl font-semibold tracking-tight">Transactions</h1>
          <p className="text-ink-soft text-sm">
            {formatDate(range.from)} – {formatDate(range.to)}
          </p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => void onExport()} loading={exporting}>
          <Download aria-hidden />
          Export CSV
        </Button>
      </div>

      <SummaryStrip totals={totals.data} loading={totals.isLoading} error={totals.error} />

      <Card className="p-3 sm:p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-1">
            <Label htmlFor="tx-search">Search</Label>
            <div className="relative mt-1.5">
              <Search className="text-ink-faint pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2" aria-hidden />
              <Input
                id="tx-search"
                value={filters.search}
                onChange={(e) => update({ search: e.target.value })}
                placeholder="Payee or note"
                className="pl-9"
                autoComplete="off"
              />
            </div>
          </div>

          <FilterSelect
            label="Type"
            value={filters.type ?? ANY}
            onChange={(v) => update({ type: v === ANY ? null : (v as TransactionType) })}
            options={[
              { value: ANY, label: 'All types' },
              { value: 'income', label: 'Income' },
              { value: 'expense', label: 'Expense' },
              { value: 'transfer', label: 'Transfer' },
            ]}
          />

          <FilterSelect
            label="Account"
            value={filters.accountId ?? ANY}
            onChange={(v) => update({ accountId: v === ANY ? null : v })}
            options={[
              { value: ANY, label: 'All accounts' },
              ...(accounts.data ?? []).map((a) => ({ value: a.id, label: a.name })),
            ]}
          />

          <FilterSelect
            label="Sort"
            value={filters.sort}
            onChange={(v) => update({ sort: v as SortKey })}
            options={SORTS.map((s) => ({ value: s.value, label: s.label }))}
          />
        </div>

        {activeFilterCount > 0 ? (
          <div className="mt-3 flex items-center gap-2">
            <Badge tone="accent">
              {activeFilterCount} filter{activeFilterCount === 1 ? '' : 's'}
            </Badge>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                update({ type: null, accountId: null, categoryId: null, search: '' })
              }
            >
              <X aria-hidden />
              Clear
            </Button>
          </div>
        ) : null}
      </Card>

      {list.isLoading ? <ListSkeleton rows={6} /> : null}

      {list.error ? (
        <ErrorState message={messageFor(list.error)} onRetry={() => void list.refetch()} />
      ) : null}

      {!list.isLoading && !list.error && rows.length === 0 ? (
        <EmptyState
          icon={ListOrdered}
          title={activeFilterCount ? 'Nothing matches those filters' : 'No transactions this month'}
          body={
            activeFilterCount
              ? 'Try widening the search, or clear the filters.'
              : 'Add your first transaction to start seeing where the money goes.'
          }
        />
      ) : null}

      {rows.length > 0 ? (
        <Card className="divide-line divide-y overflow-hidden">
          <ul>
            {rows.map((tx) => (
              <li key={tx.id}>
                <TransactionRow
                  tx={tx}
                  accountName={accountName}
                  categoryName={categoryName}
                  canWrite={canWrite}
                  onView={() => setViewing(tx)}
                  onEdit={() => setEditing(tx)}
                  onDelete={() => setDeleting(tx)}
                  onHistory={() => setAuditing(tx)}
                />
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {total > PAGE_SIZE ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-ink-soft text-sm" aria-live="polite">
            {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, total)} of {total}
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={page >= lastPage}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      ) : null}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        {editing && userId ? (
          <DialogContent title="Edit transaction">
            <TransactionForm
              workspaceId={workspaceId}
              userId={userId}
              accounts={accounts.data ?? []}
              categories={categories.data ?? []}
              existing={editing}
              onDone={() => {
                setEditing(null)
                toast.success('Transaction updated')
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Delete this transaction?"
        loading={remove.isPending}
        body={
          deleting ? (
            <>
              <span className="block">
                {TYPE_META[deleting.type].label} of <Money value={deleting.amount} /> on{' '}
                {formatDate(deleting.occurred_on)}.
              </span>
              <span className="mt-2 block">
                Balances will be recalculated. The deletion is recorded in the history trail.
              </span>
            </>
          ) : null
        }
        onConfirm={() => {
          if (!deleting) return
          remove.mutate(deleting.id, {
            onSuccess: () => {
              setDeleting(null)
              toast.success('Transaction deleted')
            },
            onError: (error) => toast.error(messageFor(error)),
          })
        }}
      />

      <DetailsDialog
        tx={viewing}
        accountName={accountName}
        categoryName={categoryName}
        canWrite={canWrite}
        onClose={() => setViewing(null)}
        onEdit={(tx) => {
          setViewing(null)
          setEditing(tx)
        }}
        onDelete={(tx) => {
          setViewing(null)
          setDeleting(tx)
        }}
        onHistory={(tx) => {
          setViewing(null)
          setAuditing(tx)
        }}
      />

      <AuditDialog
        workspaceId={workspaceId}
        tx={auditing}
        onClose={() => setAuditing(null)}
      />
    </div>
  )
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: { value: string; label: string }[]
}) {
  return (
    <div>
      <Label>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="mt-1.5" aria-label={label}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function SummaryStrip({
  totals,
  loading,
  error,
}: {
  totals: { income: number; expense: number; net: number; count: number } | undefined
  loading: boolean
  error: unknown
}) {
  if (error) return <ErrorState message={messageFor(error)} />
  return (
    <Card className="grid grid-cols-3 divide-x divide-line">
      {(
        [
          ['Income', totals?.income, 'text-income'],
          ['Expense', totals?.expense, 'text-expense'],
          ['Net', totals?.net, totals && totals.net < 0 ? 'text-expense' : 'text-ink'],
        ] as const
      ).map(([label, value, tone]) => (
        <div key={label} className="p-3 sm:p-4">
          <p className="text-ink-soft text-xs font-medium">{label}</p>
          <p className={`mt-1 text-base font-semibold sm:text-lg ${tone}`}>
            {loading || value === undefined ? (
              <span className="text-ink-faint">—</span>
            ) : (
              <Money value={value} />
            )}
          </p>
        </div>
      ))}
    </Card>
  )
}

export function TransactionRow({
  tx,
  accountName,
  categoryName,
  canWrite,
  onView,
  onEdit,
  onDelete,
  onHistory,
}: {
  tx: Transaction
  accountName: Map<string, string>
  categoryName: Map<string, string>
  canWrite: boolean
  onView: () => void
  onEdit: () => void
  onDelete: () => void
  onHistory: () => void
}) {
  const meta = TYPE_META[tx.type]
  const where =
    tx.type === 'transfer'
      ? `${accountName.get(tx.account_id) ?? '?'} → ${accountName.get(tx.transfer_account_id ?? '') ?? '?'}`
      : `${categoryName.get(tx.category_id ?? '') ?? 'Uncategorised'} · ${accountName.get(tx.account_id) ?? '?'}`

  const name = tx.payee || meta.label

  return (
    <div className="flex items-center gap-1 py-1.5 pr-3 pl-1.5 sm:pr-4 sm:pl-2.5">
      <button
        type="button"
        onClick={onView}
        className="hover:bg-surface-sunken flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1.5 text-left transition-colors"
      >
        <span className={`bg-surface-sunken grid size-9 shrink-0 place-items-center rounded-lg ${meta.text}`}>
          <meta.icon className="size-4" aria-hidden />
        </span>

        <span className="min-w-0 flex-1">
          <span className={`block truncate text-sm font-medium ${tx.payee ? 'text-ink' : 'text-ink-faint'}`}>
            {tx.payee || `No payee · ${meta.label}`}
          </span>
          <span className="text-ink-soft block truncate text-xs">
            {formatDate(tx.occurred_on)} · {where}
          </span>
          {tx.note ? (
            <span className="text-ink-faint mt-0.5 block truncate text-xs italic" title={tx.note}>
              {tx.note}
            </span>
          ) : null}
        </span>

        <TypedAmount type={tx.type} amount={tx.amount} className="shrink-0 text-sm" />
      </button>

      <div className="hidden shrink-0 gap-0.5 sm:flex">
        <Button variant="ghost" size="iconSm" onClick={onHistory} aria-label={`History for ${name}`}>
          <History aria-hidden />
        </Button>
        {canWrite ? (
          <>
            <Button variant="ghost" size="iconSm" onClick={onEdit} aria-label={`Edit ${name}`}>
              <Pencil aria-hidden />
            </Button>
            <Button variant="ghost" size="iconSm" onClick={onDelete} aria-label={`Delete ${name}`}>
              <Trash2 aria-hidden />
            </Button>
          </>
        ) : null}
      </div>

      <Menu>
        <MenuTrigger asChild>
          <Button variant="ghost" size="iconSm" className="shrink-0 sm:hidden" aria-label={`Actions for ${name}`}>
            <EllipsisVertical aria-hidden />
          </Button>
        </MenuTrigger>
        <MenuContent align="end" className="min-w-40">
          <MenuItem onSelect={onHistory}>
            <History aria-hidden />
            History
          </MenuItem>
          {canWrite ? (
            <>
              <MenuItem onSelect={onEdit}>
                <Pencil aria-hidden />
                Edit
              </MenuItem>
              <MenuItem onSelect={onDelete} className="text-expense [&_svg]:text-expense">
                <Trash2 aria-hidden />
                Delete
              </MenuItem>
            </>
          ) : null}
        </MenuContent>
      </Menu>
    </div>
  )
}

function DetailsDialog({
  tx,
  accountName,
  categoryName,
  canWrite,
  onClose,
  onEdit,
  onDelete,
  onHistory,
}: {
  tx: Transaction | null
  accountName: Map<string, string>
  categoryName: Map<string, string>
  canWrite: boolean
  onClose: () => void
  onEdit: (tx: Transaction) => void
  onDelete: (tx: Transaction) => void
  onHistory: (tx: Transaction) => void
}) {
  const account = (id: string | null) => accountName.get(id ?? '') ?? '?'
  const fields: [string, ReactNode][] = tx
    ? [
        ['Amount', <TypedAmount type={tx.type} amount={tx.amount} />],
        ['Type', TYPE_META[tx.type].label],
        ['Date', formatDate(tx.occurred_on)],
        ['Payee', tx.payee || '—'],
        tx.type === 'transfer'
          ? ['From', account(tx.account_id)]
          : ['Category', categoryName.get(tx.category_id ?? '') ?? 'Uncategorised'],
        tx.type === 'transfer'
          ? ['To', account(tx.transfer_account_id)]
          : ['Account', account(tx.account_id)],
        ['Note', tx.note || '—'],
      ]
    : []

  return (
    <Dialog open={tx !== null} onOpenChange={(open) => !open && onClose()}>
      {tx ? (
        <DialogContent title={tx.payee || TYPE_META[tx.type].label}>
          <dl className="divide-line divide-y text-sm">
            {fields.map(([label, value]) => (
              <div key={label} className="flex gap-4 py-2.5 first:pt-0">
                <dt className="text-ink-soft w-20 shrink-0">{label}</dt>
                <dd className="text-ink min-w-0 flex-1 break-words whitespace-pre-wrap">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => onHistory(tx)}>
              <History aria-hidden />
              History
            </Button>
            {canWrite ? (
              <>
                <Button variant="secondary" size="sm" onClick={() => onDelete(tx)}>
                  <Trash2 aria-hidden />
                  Delete
                </Button>
                <Button variant="secondary" size="sm" onClick={() => onEdit(tx)}>
                  <Pencil aria-hidden />
                  Edit
                </Button>
              </>
            ) : null}
          </div>
        </DialogContent>
      ) : null}
    </Dialog>
  )
}

/** The append-only trail. Written by a database trigger, not by this app. */
function AuditDialog({
  workspaceId,
  tx,
  onClose,
}: {
  workspaceId: string
  tx: Transaction | null
  onClose: () => void
}) {
  const trail = useAuditTrail(workspaceId, tx?.id ?? null)

  return (
    <Dialog open={tx !== null} onOpenChange={(open) => !open && onClose()}>
      {tx ? (
        <DialogContent title="History" description="Every change to this record, oldest at the bottom.">
          {trail.isLoading ? <ListSkeleton rows={2} /> : null}
          {trail.error ? <ErrorState message={messageFor(trail.error)} onRetry={() => void trail.refetch()} /> : null}
          <ol className="space-y-3">
            {trail.data?.map((event) => (
              <li key={event.id} className="border-line border-l-2 pl-3">
                <p className="text-ink text-sm font-medium capitalize">{event.action}</p>
                <p className="text-ink-soft text-xs">{formatTimestamp(event.created_at)}</p>
              </li>
            ))}
          </ol>
          {trail.data?.length === 0 ? (
            <p className="text-ink-soft text-sm">No history recorded for this transaction.</p>
          ) : null}
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
