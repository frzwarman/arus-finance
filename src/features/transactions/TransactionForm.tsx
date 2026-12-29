import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { TYPE_META } from '@/components/money'
import { Button } from '@/components/ui/button'
import { AmountInput, Field, Input, Textarea } from '@/components/ui/field'
import { IconTile } from '@/components/ui/tile'
import { ACCOUNT_LOOK } from '@/features/accounts/visual'
import { categoryVisual } from '@/features/categories/visual'
import { isIsoDate, todayInJakarta } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import { formatAmount, parseAmountInput } from '@/lib/money'
import { cn } from '@/lib/utils'
import type { Account, Category, Transaction, TransactionType } from '@/types/database'
import { useCreateTransaction, useUpdateTransaction, type TransactionInput } from './api'

const TYPES: TransactionType[] = ['expense', 'income', 'transfer']

/**
 * Jump straight to the amount only with a mouse and keyboard. On a phone,
 * focusing pops the keyboard while the sheet is still rising and iOS shoves
 * the page around, so there the person taps the amount when ready.
 */
const HAS_MOUSE =
  typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches

const schema = z
  .object({
    type: z.enum(['income', 'expense', 'transfer']),
    amount: z.string().min(1, 'Enter an amount'),
    occurred_on: z.string().refine(isIsoDate, 'Enter a valid date'),
    account_id: z.string().uuid('Choose an account'),
    transfer_account_id: z.string().optional().default(''),
    category_id: z.string().optional().default(''),
    payee: z.string().max(120, 'Keep this under 120 characters').optional().default(''),
    note: z.string().max(500, 'Keep this under 500 characters').optional().default(''),
  })
  .superRefine((value, ctx) => {
    const parsed = parseAmountInput(value.amount)
    if (!parsed.ok) {
      ctx.addIssue({ code: 'custom', path: ['amount'], message: parsed.error })
    } else if (parsed.value <= 0) {
      ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Amount must be more than zero' })
    }

    if (value.type === 'transfer') {
      if (!value.transfer_account_id) {
        ctx.addIssue({ code: 'custom', path: ['transfer_account_id'], message: 'Choose a destination account' })
      } else if (value.transfer_account_id === value.account_id) {
        ctx.addIssue({
          code: 'custom',
          path: ['transfer_account_id'],
          message: 'Choose a different account to transfer into',
        })
      }
    } else if (!value.category_id) {
      ctx.addIssue({ code: 'custom', path: ['category_id'], message: 'Choose a category' })
    }
  })

type FormValues = z.input<typeof schema>

export function TransactionForm({
  workspaceId,
  userId,
  accounts,
  categories,
  existing,
  defaultDate,
  defaultType,
  onDone,
}: {
  workspaceId: string
  userId: string
  accounts: Account[]
  categories: Category[]
  existing?: Transaction
  defaultDate?: string
  /** Pre-selects the type, e.g. from the Home quick actions. */
  defaultType?: TransactionType
  /** Called on cancel and on save; a new entry passes its date along. */
  onDone: (created?: TransactionInput) => void
}) {
  const create = useCreateTransaction(workspaceId, userId)
  const update = useUpdateTransaction(workspaceId)
  const [submitError, setSubmitError] = useState<string | null>(null)

  /**
   * Idempotency key for this form instance. The database has a unique index on
   * (workspace_id, client_request_id), so a double-click or a retried request
   * lands on the same row rather than creating a second transaction.
   */
  const requestId = useRef(crypto.randomUUID())

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: existing
      ? {
          type: existing.type,
          amount: formatAmount(existing.amount),
          occurred_on: existing.occurred_on,
          account_id: existing.account_id,
          transfer_account_id: existing.transfer_account_id ?? '',
          category_id: existing.category_id ?? '',
          payee: existing.payee ?? '',
          note: existing.note ?? '',
        }
      : {
          type: defaultType ?? 'expense',
          amount: '',
          occurred_on: defaultDate ?? todayInJakarta(),
          account_id: accounts[0]?.id ?? '',
          transfer_account_id: '',
          category_id: '',
          payee: '',
          note: '',
        },
  })

  const type = form.watch('type')
  const accountId = form.watch('account_id')

  // A category is bound to a kind by a foreign key, so the picker must reset
  // when the type changes or the form would submit an impossible pair.
  useEffect(() => {
    const current = form.getValues('category_id')
    if (!current) return
    const category = categories.find((c) => c.id === current)
    if (!category || category.kind !== type) form.setValue('category_id', '')
  }, [type, categories, form])

  const relevantCategories = categories.filter((c) => type !== 'transfer' && c.kind === type)
  const busy = create.isPending || update.isPending

  async function onSubmit(values: FormValues) {
    setSubmitError(null)
    const parsed = parseAmountInput(values.amount)
    if (!parsed.ok) return

    const input: TransactionInput = {
      type: values.type,
      amount: parsed.value,
      occurred_on: values.occurred_on,
      account_id: values.account_id,
      transfer_account_id: values.type === 'transfer' ? (values.transfer_account_id ?? null) || null : null,
      category_id: values.type === 'transfer' ? null : (values.category_id ?? null) || null,
      payee: values.payee?.trim() || null,
      note: values.note?.trim() || null,
    }

    try {
      if (existing) {
        await update.mutateAsync({ id: existing.id, updatedAt: existing.updated_at, input })
      } else {
        await create.mutateAsync({ input, clientRequestId: requestId.current })
        requestId.current = crypto.randomUUID()
        onDone(input)
        return
      }
      onDone()
    } catch (err) {
      setSubmitError(messageFor(err, 'Could not save this transaction.'))
    }
  }

  const errors = form.formState.errors

  return (
    <form className="space-y-5" onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <fieldset>
        <legend className="sr-only">Type</legend>
        <div className="bg-surface-sunken grid grid-cols-3 gap-1 rounded-full p-1">
          {TYPES.map((value) => {
            const meta = TYPE_META[value]
            const selected = type === value
            return (
              <button
                key={value}
                type="button"
                aria-pressed={selected}
                onClick={() => form.setValue('type', value, { shouldValidate: false })}
                className={cn(
                  'pressable flex h-10 items-center justify-center gap-1.5 rounded-full text-sm font-bold transition-colors',
                  selected ? TYPE_PILL[value] : 'text-ink-soft hover:text-ink',
                )}
              >
                <meta.icon className="size-4" strokeWidth={2.5} aria-hidden />
                {meta.label}
              </button>
            )
          })}
        </div>
      </fieldset>

      <Field label="Amount" required error={errors.amount?.message} hint="Whole rupiah.">
        {(p) => (
          <AmountInput
            {...p}
            {...form.register('amount')}
            placeholder="0"
            variant="hero"
            autoFocus={!existing && HAS_MOUSE}
          />
        )}
      </Field>

      {type === 'transfer' ? null : (
        <Field label="Category" required error={errors.category_id?.message}>
          {(p, { labelId }) => (
            <Controller
              control={form.control}
              name="category_id"
              render={({ field }) => (
                <div
                  role="group"
                  aria-labelledby={labelId}
                  aria-describedby={p['aria-describedby']}
                  className="grid grid-cols-3 gap-2 sm:grid-cols-4"
                >
                  {relevantCategories.map((c) => {
                    const visual = categoryVisual(c)
                    const selected = field.value === c.id
                    return (
                      <button
                        key={c.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => field.onChange(c.id)}
                        className={cn(
                          'pressable flex min-w-0 flex-col items-center gap-1 rounded-tile border-2 px-1 py-2 transition-colors',
                          selected ? 'border-accent bg-accent-soft' : 'hover:bg-surface-sunken border-transparent',
                        )}
                      >
                        <IconTile icon={visual.icon} tone={visual.tone} color={visual.color} size="sm" />
                        <span className="text-ink line-clamp-2 w-full text-center text-xs leading-tight font-bold break-words">
                          {c.name}
                        </span>
                      </button>
                    )
                  })}
                </div>
              )}
            />
          )}
        </Field>
      )}

      <Field
        label={type === 'transfer' ? 'From account' : 'Account'}
        required
        error={errors.account_id?.message}
      >
        {(p, { labelId }) => (
          <Controller
            control={form.control}
            name="account_id"
            render={({ field }) => (
              <AccountChips
                labelId={labelId}
                describedBy={p['aria-describedby']}
                accounts={accounts}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
        )}
      </Field>

      {type === 'transfer' ? (
        <Field label="To account" required error={errors.transfer_account_id?.message}>
          {(p, { labelId }) => (
            <Controller
              control={form.control}
              name="transfer_account_id"
              render={({ field }) => (
                <AccountChips
                  labelId={labelId}
                  describedBy={p['aria-describedby']}
                  accounts={accounts.filter((a) => a.id !== accountId)}
                  value={field.value ?? ''}
                  onChange={field.onChange}
                />
              )}
            />
          )}
        </Field>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={type === 'income' ? 'Source' : 'Payee'} error={errors.payee?.message}>
          {(p) => <Input {...p} {...form.register('payee')} placeholder="Optional" autoComplete="off" />}
        </Field>
        <Field label="Date" required error={errors.occurred_on?.message}>
          {(p) => <Input {...p} type="date" max={todayInJakarta()} {...form.register('occurred_on')} />}
        </Field>
      </div>

      <Field label="Note" error={errors.note?.message}>
        {(p) => <Textarea {...p} {...form.register('note')} placeholder="Optional" rows={2} />}
      </Field>

      {submitError ? (
        <p role="alert" className="text-expense text-sm font-medium">
          {submitError}
        </p>
      ) : null}

      {/* Pinned to the bottom of the sheet so the action never scrolls away. The solid
          shadow covers the sheet's own padding, where the form would show through. */}
      <div className="bg-surface-raised border-line shadow-[0_2.5rem_0_var(--color-surface-raised)] sticky bottom-0 -mx-4 flex gap-2 border-t px-4 pt-3 sm:-mx-5 sm:px-5">
        <Button type="button" variant="ghost" onClick={() => onDone()} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="lg" className="flex-1" loading={busy}>
          {existing ? 'Save changes' : 'Add transaction'}
        </Button>
      </div>
    </form>
  )
}

/** Selected type pill, tinted with that type's meaning. */
const TYPE_PILL: Record<TransactionType, string> = {
  expense: 'bg-expense-soft text-expense shadow-card',
  income: 'bg-income-soft text-income shadow-card',
  transfer: 'bg-transfer-soft text-transfer shadow-card',
}

/** One tap per account instead of a dropdown: there are rarely more than a handful. */
function AccountChips({
  labelId,
  describedBy,
  accounts,
  value,
  onChange,
}: {
  labelId: string
  describedBy: string | undefined
  accounts: Account[]
  value: string
  onChange: (id: string) => void
}) {
  return (
    <div role="group" aria-labelledby={labelId} aria-describedby={describedBy} className="flex flex-wrap gap-2">
      {accounts.map((a) => {
        const Icon = ACCOUNT_LOOK[a.type].icon
        const selected = value === a.id
        return (
          <button
            key={a.id}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(a.id)}
            className={cn(
              'pressable inline-flex h-10 items-center gap-2 rounded-full border-2 pr-4 pl-3 text-sm font-bold transition-colors',
              selected
                ? 'border-accent bg-accent-soft text-accent-ink'
                : 'border-line text-ink-soft hover:text-ink hover:bg-surface-sunken',
            )}
          >
            <Icon className="size-4" aria-hidden />
            {a.name}
          </button>
        )
      })}
    </div>
  )
}
