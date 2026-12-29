import { zodResolver } from '@hookform/resolvers/zod'
import { Archive, ArchiveRestore, Pencil, Plus, Wallet, WalletCards } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Money } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/dialog'
import { Badge, EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback'
import { AmountInput, Field, Input } from '@/components/ui/field'
import { ChipGroup, PageHeader } from '@/components/ui/page'
import { IconTile } from '@/components/ui/tile'
import { useSession, useWorkspace } from '@/features/auth/session'
import { isIsoDate, formatDate, todayInJakarta } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import { formatAmount, parseAmountInput } from '@/lib/money'
import { cn } from '@/lib/utils'
import {
  ACCOUNT_TYPES,
  useAccounts,
  useCreateAccount,
  useSetAccountArchived,
  useUpdateAccount,
  type AccountWithBalance,
} from './api'
import { ACCOUNT_LOOK } from './visual'

const LOOK = ACCOUNT_LOOK

const TYPE_OPTIONS = ACCOUNT_TYPES.map((t) => ({ ...t, icon: LOOK[t.value].icon }))

const schema = z.object({
  name: z.string().trim().min(1, 'Give the account a name').max(60, 'Keep the name under 60 characters'),
  type: z.enum(['cash', 'bank', 'ewallet']),
  opening_balance: z.string(),
  opening_date: z.string().refine(isIsoDate, 'Enter a valid date'),
})
type FormValues = z.input<typeof schema>

export function AccountsPage() {
  const { active, canWrite } = useWorkspace()
  const workspaceId = active?.id ?? ''
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<AccountWithBalance | null>(null)
  const [creating, setCreating] = useState(false)

  const accounts = useAccounts(workspaceId, { includeArchived: showArchived })

  return (
    <div className="space-y-5">
      <PageHeader
        title="Accounts"
        subtitle="Balances update from your opening balance and every transaction."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setShowArchived((v) => !v)}>
              {showArchived ? 'Hide archived' : 'Show archived'}
            </Button>
            {canWrite ? (
              <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
                <Plus aria-hidden />
                New account
              </Button>
            ) : null}
          </>
        }
      />

      {accounts.isLoading ? (
        <div role="status" aria-label="Loading" className="space-y-4">
          <Skeleton className="h-22 rounded-card" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-42 rounded-card sm:h-44" />
            ))}
          </div>
        </div>
      ) : null}

      {accounts.error ? (
        <ErrorState message={messageFor(accounts.error)} onRetry={() => void accounts.refetch()} />
      ) : null}

      {accounts.data?.length === 0 ? (
        <Card>
          <EmptyState
            icon={Wallet}
            title="No accounts yet"
            body="Add the places you keep money: a bank account, your wallet, an e-wallet."
            action={
              canWrite ? (
                <Button variant="primary" onClick={() => setCreating(true)}>
                  <Plus aria-hidden />
                  New account
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : null}

      {accounts.data?.length ? (
        <>
          <TotalCard accounts={accounts.data} />
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {accounts.data.map((account) => (
              <AccountCard
                key={account.id}
                account={account}
                canWrite={canWrite}
                onEdit={() => setEditing(account)}
                workspaceId={workspaceId}
              />
            ))}
          </ul>
        </>
      ) : null}

      <AccountDialog
        open={creating || editing !== null}
        onOpenChange={(open) => {
          if (!open) {
            setCreating(false)
            setEditing(null)
          }
        }}
        workspaceId={workspaceId}
        existing={editing}
      />
    </div>
  )
}

/** The sum of every active account. Archived ones keep their history but not a place in the total. */
function TotalCard({ accounts }: { accounts: AccountWithBalance[] }) {
  const open = accounts.filter((a) => a.archived_at === null)
  const total = open.reduce((sum, a) => sum + a.balance, 0)
  return (
    <Card className="flex items-center gap-3 p-4">
      <IconTile icon={WalletCards} tone="mint" />
      <div className="min-w-0">
        <p className="text-ink-soft text-sm font-semibold">
          Across {open.length} {open.length === 1 ? 'account' : 'accounts'}
        </p>
        {/* Never truncated: a cut-off amount is a wrong amount. */}
        <p className="text-ink text-[1.75rem] leading-tight font-extrabold tracking-tight">
          <Money value={total} />
        </p>
      </div>
    </Card>
  )
}

function AccountCard({
  account,
  canWrite,
  onEdit,
  workspaceId,
}: {
  account: AccountWithBalance
  canWrite: boolean
  onEdit: () => void
  workspaceId: string
}) {
  const look = LOOK[account.type]
  const archive = useSetAccountArchived(workspaceId)
  const [confirming, setConfirming] = useState(false)
  const archived = account.archived_at !== null

  return (
    <li className={cn('relative overflow-hidden rounded-card p-4 sm:p-5', look.card)}>
      {/* Two soft circles in the corner: the wallet-card look, decoration only. */}
      <span aria-hidden className={cn('absolute -top-16 -right-12 size-40 rounded-full opacity-15', look.blob)} />
      <span aria-hidden className={cn('absolute -top-2 -right-24 size-40 rounded-full opacity-10', look.blob)} />

      <div className="relative flex items-start gap-3">
        <IconTile icon={look.icon} tone={look.tone} className="bg-surface-raised" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-ink min-w-0 truncate text-base font-bold">{account.name}</h2>
            {archived ? <Badge className="bg-surface-raised shrink-0">Archived</Badge> : null}
          </div>
          <p className="text-ink-soft mt-0.5 text-xs font-semibold">
            {look.label} · <span className="whitespace-nowrap">Opened {formatDate(account.opening_date)}</span>
          </p>
        </div>
      </div>

      <p className="text-ink relative mt-4 text-2xl font-extrabold tracking-tight">
        <Money value={account.balance} />
      </p>

      {canWrite ? (
        <div className="relative mt-2 -ml-3 flex gap-1">
          <Button variant="ghost" size="sm" className="hover:bg-surface-raised/70" onClick={onEdit}>
            <Pencil aria-hidden />
            Edit
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="hover:bg-surface-raised/70"
            onClick={() => setConfirming(true)}
          >
            {archived ? <ArchiveRestore aria-hidden /> : <Archive aria-hidden />}
            {archived ? 'Restore' : 'Archive'}
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={archived ? `Restore ${account.name}?` : `Archive ${account.name}?`}
        confirmLabel={archived ? 'Restore' : 'Archive'}
        destructive={!archived}
        loading={archive.isPending}
        body={
          archived
            ? 'The account will appear in pickers again.'
            : 'Its history and balance are kept; it just stops appearing when you add a transaction.'
        }
        onConfirm={() => {
          archive.mutate(
            { id: account.id, archived: !archived, updatedAt: account.updated_at },
            {
              onSuccess: () => {
                setConfirming(false)
                toast.success(archived ? 'Account restored' : 'Account archived')
              },
              onError: (error) => toast.error(messageFor(error)),
            },
          )
        }}
      />
    </li>
  )
}

export function AccountDialog({
  open,
  onOpenChange,
  workspaceId,
  existing,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  workspaceId: string
  existing: AccountWithBalance | null
}) {
  const { userId } = useSession()
  const create = useCreateAccount(workspaceId, userId ?? '')
  const update = useUpdateAccount(workspaceId)
  const [error, setError] = useState<string | null>(null)

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    values: {
      name: existing?.name ?? '',
      type: existing?.type ?? 'bank',
      opening_balance: existing ? formatAmount(existing.opening_balance) : '0',
      opening_date: existing?.opening_date ?? todayInJakarta(),
    },
  })

  const errors = form.formState.errors
  const busy = create.isPending || update.isPending

  async function onSubmit(values: FormValues) {
    setError(null)
    // Empty or zero is a fine place to start. The parser is for entries, which never are.
    const zero = /^(Rp)?\s*0*$/i.test(values.opening_balance.trim())
    const amount = zero ? { ok: true as const, value: 0 } : parseAmountInput(values.opening_balance)
    if (!amount.ok) {
      form.setError('opening_balance', { message: amount.error })
      return
    }
    const payload = {
      name: values.name.trim(),
      type: values.type,
      opening_balance: amount.value,
      opening_date: values.opening_date,
    }
    try {
      if (existing) {
        await update.mutateAsync({ id: existing.id, updatedAt: existing.updated_at, ...payload })
        toast.success('Account updated')
      } else {
        await create.mutateAsync(payload)
        toast.success('Account created')
      }
      onOpenChange(false)
    } catch (err) {
      setError(messageFor(err, 'Could not save this account.'))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <DialogContent
          title={existing ? 'Edit account' : 'New account'}
          description={
            existing
              ? 'Changing the opening balance recalculates every balance shown.'
              : 'The opening balance is what was in the account on its start date.'
          }
        >
          <form className="space-y-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
            <Field label="Name" required error={errors.name?.message}>
              {(p) => <Input {...p} {...form.register('name')} placeholder="e.g. BCA" autoComplete="off" />}
            </Field>

            {/* The chips name themselves as a group called Type. */}
            <Field label="Type" required error={errors.type?.message}>
              {() => (
                <Controller
                  control={form.control}
                  name="type"
                  render={({ field }) => (
                    <ChipGroup label="Type" value={field.value} options={TYPE_OPTIONS} onChange={field.onChange} />
                  )}
                />
              )}
            </Field>

            <Field
              label="Opening balance"
              error={errors.opening_balance?.message}
              hint="Whole rupiah. This is a starting point, not income."
            >
              {(p) => <AmountInput {...p} {...form.register('opening_balance')} />}
            </Field>

            <Field
              label="Opening date"
              required
              error={errors.opening_date?.message}
              hint="Transactions cannot be dated before this."
            >
              {(p) => <Input {...p} type="date" {...form.register('opening_date')} />}
            </Field>

            {error ? (
              <p role="alert" className="text-expense text-sm font-medium">
                {error}
              </p>
            ) : null}

            <div className="flex gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" size="lg" className="flex-1" loading={busy}>
                {existing ? 'Save changes' : 'Create account'}
              </Button>
            </div>
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
