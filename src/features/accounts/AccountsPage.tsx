import { zodResolver } from '@hookform/resolvers/zod'
import { Archive, ArchiveRestore, Banknote, Pencil, Plus, Smartphone, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'
import { Money } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/dialog'
import { Badge, EmptyState, ErrorState, ListSkeleton } from '@/components/ui/feedback'
import {
  AmountInput,
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/field'
import { useSession, useWorkspace } from '@/features/auth/session'
import { isIsoDate, formatDate, todayInJakarta } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import { formatAmount, parseAmountInput } from '@/lib/money'
import type { AccountType } from '@/types/database'
import {
  ACCOUNT_TYPES,
  useAccounts,
  useCreateAccount,
  useSetAccountArchived,
  useUpdateAccount,
  type AccountWithBalance,
} from './api'

const ICONS: Record<AccountType, typeof Wallet> = {
  cash: Wallet,
  bank: Banknote,
  ewallet: Smartphone,
}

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-ink text-xl font-semibold tracking-tight">Accounts</h1>
          <p className="text-ink-soft text-sm">
            Balances are calculated from your opening balance and every transaction.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? 'Hide archived' : 'Show archived'}
          </Button>
          {canWrite ? (
            <Button variant="primary" size="sm" onClick={() => setCreating(true)}>
              <Plus aria-hidden />
              New account
            </Button>
          ) : null}
        </div>
      </div>

      {accounts.isLoading ? <ListSkeleton /> : null}

      {accounts.error ? (
        <ErrorState message={messageFor(accounts.error)} onRetry={() => void accounts.refetch()} />
      ) : null}

      {accounts.data?.length === 0 ? (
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
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {accounts.data?.map((account) => (
          <AccountCard
            key={account.id}
            account={account}
            canWrite={canWrite}
            onEdit={() => setEditing(account)}
            workspaceId={workspaceId}
          />
        ))}
      </div>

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
  const Icon = ICONS[account.type]
  const archive = useSetAccountArchived(workspaceId)
  const [confirming, setConfirming] = useState(false)
  const archived = account.archived_at !== null

  return (
    <Card className="p-4">
      <div className="flex items-start gap-3">
        <span className="bg-surface-sunken text-ink-soft grid size-9 shrink-0 place-items-center rounded-lg">
          <Icon className="size-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="text-ink truncate text-sm font-semibold">{account.name}</h2>
            {archived ? <Badge>Archived</Badge> : null}
          </div>
          <p className="text-ink-faint text-xs capitalize">
            {ACCOUNT_TYPES.find((t) => t.value === account.type)?.label} · since{' '}
            {formatDate(account.opening_date)}
          </p>
        </div>
      </div>

      <p className="text-ink mt-3 text-lg font-semibold">
        <Money value={account.balance} />
      </p>

      {canWrite ? (
        <div className="mt-3 flex gap-1">
          <Button variant="ghost" size="sm" onClick={onEdit}>
            <Pencil aria-hidden />
            Edit
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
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
    </Card>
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
    const amount = parseAmountInput(values.opening_balance || '0')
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

            <Field label="Type" required error={errors.type?.message}>
              {(p) => (
                <Controller
                  control={form.control}
                  name="type"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger {...p}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ACCOUNT_TYPES.map((t) => (
                          <SelectItem key={t.value} value={t.value}>
                            {t.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              )}
            </Field>

            <Field
              label="Opening balance"
              error={errors.opening_balance?.message}
              hint="Whole rupiah. This is a starting point, not income."
            >
              {(p) => (
                <AmountInput {...p} {...form.register('opening_balance')} />
              )}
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

            <div className="flex justify-end gap-2 pt-1">
              <Button type="button" variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={busy}>
                {existing ? 'Save changes' : 'Create account'}
              </Button>
            </div>
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
