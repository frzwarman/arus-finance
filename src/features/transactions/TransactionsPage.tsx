import { Download, EllipsisVertical, FileSpreadsheet, FileText, History, ListOrdered, Pencil, Search, Trash2, X } from 'lucide-react'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Money, TYPE_META, TypedAmount } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/dialog'
import { EmptyState, ErrorState, ListSkeleton } from '@/components/ui/feedback'
import { Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/field'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { ChipGroup, PageHeader, StatTiles } from '@/components/ui/page'
import { Face, TxIcon } from './TxIcon'
import { useMonth } from '@/app/month'
import { useAccounts } from '@/features/accounts/api'
import { useSession, useWorkspace } from '@/features/auth/session'
import { useCategories } from '@/features/categories/api'
import { usePeople, type Person } from '@/features/workspaces/api'
import { addDays, formatDate, formatTimestamp, monthRange, todayInJakarta } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import { cn } from '@/lib/utils'
import type { Category, Transaction, TransactionType } from '@/types/database'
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
import { exportTransactions, type ExportFormat } from './export'
import { tell } from './history'
import { TransactionForm } from './TransactionForm'

const ANY = '__any__'
type TypeFilter = 'all' | TransactionType

export function TransactionsPage() {
  const { active, canWrite } = useWorkspace()
  const { userId } = useSession()
  const { month, when } = useMonth()
  const workspaceId = active?.id ?? ''
  const range = monthRange(month)

  // The category comes with the address, from a row of Home's river.
  const { category: categoryId = null } = useSearch({ from: '/app/transactions' })
  const navigate = useNavigate()
  const [filters, setFilters] = useState<Omit<TxFilters, 'from' | 'to' | 'categoryId'>>({
    type: null,
    accountId: null,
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
    () => ({ ...filters, categoryId, from: range.from, to: range.to }),
    [filters, categoryId, range.from, range.to],
  )

  const accounts = useAccounts(workspaceId, { includeArchived: true })
  const categories = useCategories(workspaceId, { includeArchived: true })
  const people = usePeople(workspaceId)
  const list = useTransactions(workspaceId, full, page)
  const totals = useTransactionTotals(workspaceId, full)
  const remove = useDeleteTransaction(workspaceId)

  const accountName = useMemo(
    () => new Map((accounts.data ?? []).map((a) => [a.id, a.name])),
    [accounts.data],
  )
  const categoryById = useMemo(
    () => new Map((categories.data ?? []).map((c) => [c.id, c])),
    [categories.data],
  )

  function update(patch: Partial<typeof filters>) {
    setFilters((f) => ({ ...f, ...patch }))
    setPage(0)
  }
  function allCategories() {
    setPage(0)
    void navigate({ to: '/transactions', replace: true })
  }

  const activeFilterCount =
    (filters.type ? 1 : 0) +
    (filters.accountId ? 1 : 0) +
    (categoryId ? 1 : 0) +
    (filters.search.trim() ? 1 : 0)

  const rows = list.data?.rows ?? []
  const total = list.data?.total ?? 0
  const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1)

  async function onExport(format: ExportFormat) {
    setExporting(true)
    try {
      // Exports every matching row, not just the page on screen.
      const all = await fetchAllTransactions(workspaceId, full)
      exportTransactions(all, accounts.data ?? [], categories.data ?? [], active?.name ?? 'workspace', format)
      toast.success(`Exported ${all.length} transaction${all.length === 1 ? '' : 's'}`)
    } catch (err) {
      toast.error(messageFor(err, 'Could not export.'))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Transactions"
        subtitle={`${formatDate(range.from)} to ${formatDate(range.to)}`}
        actions={
          <Menu>
            <MenuTrigger asChild>
              <Button variant="secondary" size="sm" loading={exporting}>
                <Download aria-hidden />
                Export
              </Button>
            </MenuTrigger>
            <MenuContent align="end" className="min-w-40">
              <MenuItem onSelect={() => void onExport('csv')}>
                <FileText aria-hidden /> CSV
              </MenuItem>
              <MenuItem onSelect={() => void onExport('xlsx')}>
                <FileSpreadsheet aria-hidden /> Excel (.xlsx)
              </MenuItem>
            </MenuContent>
          </Menu>
        }
      />

      {totals.error ? (
        <ErrorState message={messageFor(totals.error)} onRetry={() => void totals.refetch()} />
      ) : (
        <StatTiles income={totals.data?.income} expense={totals.data?.expense} loading={totals.isLoading} />
      )}

      <div className="space-y-3 lg:flex lg:flex-wrap lg:items-center lg:gap-2 lg:space-y-0">
        <div className="relative lg:min-w-40 lg:flex-1">
          <Search
            className="text-ink-faint pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2"
            aria-hidden
          />
          <Input
            type="search"
            aria-label="Search"
            value={filters.search}
            onChange={(e) => update({ search: e.target.value })}
            placeholder="Search payee or note…"
            className="h-12 rounded-full pl-10 lg:h-11"
            autoComplete="off"
          />
        </div>

        <ChipGroup<TypeFilter>
          label="Type"
          value={filters.type ?? 'all'}
          onChange={(v) => update({ type: v === 'all' ? null : v })}
          options={[
            { value: 'all', label: 'All' },
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' },
            { value: 'transfer', label: 'Transfer' },
          ]}
        />

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {categoryId ? (
            <Button variant="soft" size="sm" className="col-span-2 justify-self-start" onClick={allCategories}>
              <span className="sr-only">Show every category, not only </span>
              {categoryById.get(categoryId)?.name ?? 'One category'}
              <X aria-hidden />
            </Button>
          ) : null}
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
          {activeFilterCount > 0 ? (
            <Button
              variant="ghost"
              size="sm"
              className="col-span-2 justify-self-start"
              onClick={() => {
                update({ type: null, accountId: null, search: '' })
                if (categoryId) allCategories()
              }}
            >
              <X aria-hidden />
              <span>
                Clear
                <span className="lg:sr-only">
                  {' '}
                  {activeFilterCount} filter{activeFilterCount === 1 ? '' : 's'}
                </span>
              </span>
            </Button>
          ) : null}
        </div>
      </div>

      {list.isLoading ? <ListSkeleton rows={6} /> : null}

      {list.error ? (
        <ErrorState message={messageFor(list.error)} onRetry={() => void list.refetch()} />
      ) : null}

      {!list.isLoading && !list.error && rows.length === 0 ? (
        <EmptyState
          icon={ListOrdered}
          title={activeFilterCount ? 'Nothing matches those filters' : `No transactions ${when}`}
          body={
            activeFilterCount
              ? 'Try widening the search, or clear the filters.'
              : canWrite
                ? 'Add your first transaction to start seeing where the money goes.'
                : 'What the others write down shows up here.'
          }
        />
      ) : null}

      {rows.length > 0 ? (
        <div className="space-y-4 lg:space-y-1.5">
          {groupRows(rows, filters.sort).map((group) => (
            <section
              key={group.key}
              aria-label={group.label ?? undefined}
              className={cn(group.label && 'lg:grid lg:grid-cols-[6rem_minmax(0,1fr)]')}
            >
              {/* From lg the day stands beside its rows, where it costs no height. */}
              {group.label ? (
                <h2 className="text-ink-soft mb-2 px-1 text-xs font-bold lg:mt-4 lg:mb-0">{group.label}</h2>
              ) : null}
              <Card className="overflow-hidden p-1.5 lg:p-0.5">
                <ul className="divide-line divide-y">
                  {group.rows.map((tx) => (
                    <li key={tx.id}>
                      <TransactionRow
                        tx={tx}
                        accountName={accountName}
                        categories={categoryById}
                        by={people?.get(tx.created_by)}
                        showDate={!group.label}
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
            </section>
          ))}
        </div>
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
        categories={categoryById}
        by={people?.get(viewing?.created_by ?? '')}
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
        people={people}
        nameOf={(id) => accountName.get(id) ?? categoryById.get(id)?.name}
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
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="h-11 rounded-full font-semibold sm:w-48 lg:w-40" aria-label={label}>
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
  )
}

/**
 * Sorted by date, the list reads like a statement: grouped under Today,
 * Yesterday, then the date. Sorted by amount, dates would interleave, so the
 * list stays flat and each row shows its own date.
 */
function groupRows(rows: Transaction[], sort: SortKey) {
  if (sort !== 'date_desc' && sort !== 'date_asc') return [{ key: 'all', label: null, rows }]
  const today = todayInJakarta()
  const yesterday = addDays(today, -1)
  const groups: { key: string; label: string | null; rows: Transaction[] }[] = []
  for (const tx of rows) {
    const last = groups.at(-1)
    if (last?.key === tx.occurred_on) {
      last.rows.push(tx)
    } else {
      const label =
        tx.occurred_on === today ? 'Today' : tx.occurred_on === yesterday ? 'Yesterday' : formatDate(tx.occurred_on)
      groups.push({ key: tx.occurred_on, label, rows: [tx] })
    }
  }
  return groups
}

export function TransactionRow({
  tx,
  accountName,
  categories,
  by,
  showDate = true,
  canWrite,
  onView,
  onEdit,
  onDelete,
  onHistory,
}: {
  tx: Transaction
  accountName: Map<string, string>
  categories: Map<string, Category>
  /** Who wrote it down, in a workspace with more than one person. */
  by?: Person
  /** False inside a day group, whose heading already says the date. */
  showDate?: boolean
  canWrite: boolean
  onView: () => void
  onEdit: () => void
  onDelete: () => void
  onHistory: () => void
}) {
  const meta = TYPE_META[tx.type]
  const category = tx.category_id ? categories.get(tx.category_id) : undefined
  const where =
    tx.type === 'transfer'
      ? `${accountName.get(tx.account_id) ?? '?'} to ${accountName.get(tx.transfer_account_id ?? '') ?? '?'}`
      : `${category?.name ?? 'Uncategorised'}, ${accountName.get(tx.account_id) ?? '?'}`

  const name = tx.payee || meta.label

  return (
    <div className="flex items-center gap-1 pr-1">
      <button
        type="button"
        onClick={onView}
        className="pressable hover:bg-surface-sunken flex min-w-0 flex-1 items-center gap-3 rounded-tile p-2 text-left transition-colors lg:py-1"
      >
        <TxIcon tx={tx} category={category} by={by} dense />

        <span className="min-w-0 flex-1 xl:grid xl:grid-cols-[minmax(0,4fr)_minmax(0,3fr)_minmax(0,3fr)] xl:items-center xl:gap-4">
          <span className={cn('block truncate text-sm font-bold', tx.payee ? 'text-ink' : 'text-ink-faint')}>
            {tx.payee || `No payee, ${meta.label.toLowerCase()}`}
          </span>
          <span className="text-ink-soft block truncate text-xs">
            {showDate ? `${formatDate(tx.occurred_on)}, ` : ''}
            {where}
          </span>
          {tx.note ? (
            <span className="text-ink-faint mt-0.5 block truncate text-xs italic xl:mt-0" title={tx.note}>
              {tx.note}
            </span>
          ) : null}
        </span>

        {by ? (
          <span className="text-ink-soft hidden w-20 shrink-0 items-center gap-2 text-xs font-semibold lg:flex">
            <Face person={by} />
            <span className="truncate">{by.firstName}</span>
          </span>
        ) : null}
        <TypedAmount type={tx.type} amount={tx.amount} className="shrink-0 text-sm font-extrabold lg:min-w-28 lg:text-right" />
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
  categories,
  by,
  canWrite,
  onClose,
  onEdit,
  onDelete,
  onHistory,
}: {
  tx: Transaction | null
  accountName: Map<string, string>
  categories: Map<string, Category>
  by?: Person
  canWrite: boolean
  onClose: () => void
  onEdit: (tx: Transaction) => void
  onDelete: (tx: Transaction) => void
  onHistory: (tx: Transaction) => void
}) {
  const account = (id: string | null) => accountName.get(id ?? '') ?? '?'
  const fields: [string, ReactNode][] = tx
    ? [
        ['Type', TYPE_META[tx.type].label],
        ['Date', formatDate(tx.occurred_on)],
        ['Payee', tx.payee || 'None'],
        tx.type === 'transfer'
          ? ['From', account(tx.account_id)]
          : ['Category', categories.get(tx.category_id ?? '')?.name ?? 'Uncategorised'],
        tx.type === 'transfer'
          ? ['To', account(tx.transfer_account_id)]
          : ['Account', account(tx.account_id)],
        ['Note', tx.note || 'None'],
        ...(by ? [['Added by', by.firstName] as [string, ReactNode]] : []),
      ]
    : []

  return (
    <Dialog open={tx !== null} onOpenChange={(open) => !open && onClose()}>
      {tx ? (
        <DialogContent title={tx.payee || TYPE_META[tx.type].label}>
          <div className="bg-surface-sunken mb-4 flex items-center gap-3 rounded-tile p-3">
            <TxIcon tx={tx} category={tx.category_id ? categories.get(tx.category_id) : undefined} by={by} />
            <TypedAmount type={tx.type} amount={tx.amount} className="text-2xl font-extrabold tracking-tight" />
          </div>
          <dl className="divide-line divide-y text-sm">
            {fields.map(([label, value]) => (
              <div key={label} className="flex gap-4 py-2.5 first:pt-0">
                <dt className="text-ink-soft w-20 shrink-0 font-semibold">{label}</dt>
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
  people,
  nameOf,
  onClose,
}: {
  workspaceId: string
  tx: Transaction | null
  people: Map<string, Person> | null
  /** The name behind an account's or a category's id. */
  nameOf: (id: string) => string | undefined
  onClose: () => void
}) {
  const { userId } = useSession()
  const trail = useAuditTrail(workspaceId, tx?.id ?? null)

  return (
    <Dialog open={tx !== null} onOpenChange={(open) => !open && onClose()}>
      {tx ? (
        <DialogContent title="History" description="Every change to this record, oldest at the bottom.">
          {trail.isLoading ? <ListSkeleton rows={2} /> : null}
          {trail.error ? <ErrorState message={messageFor(trail.error)} onRetry={() => void trail.refetch()} /> : null}
          <ol className="space-y-3">
            {trail.data?.map((event) => {
              const person = people?.get(event.actor_id ?? '')
              const who = person?.firstName ?? (event.actor_id === userId ? 'You' : 'Someone who left')
              return (
                <li key={event.id} className={cn('flex gap-3', !person && 'border-line border-l-2 pl-3')}>
                  {person ? <Face person={person} className="size-8 text-sm" /> : null}
                  <div className="min-w-0">
                    <p className="text-ink text-sm font-medium break-words">{tell(event, who, nameOf)}</p>
                    <p className="text-ink-soft text-xs">{formatTimestamp(event.created_at)}</p>
                  </div>
                </li>
              )
            })}
          </ol>
          {trail.data?.length === 0 ? (
            <p className="text-ink-soft text-sm">No history recorded for this transaction.</p>
          ) : null}
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
