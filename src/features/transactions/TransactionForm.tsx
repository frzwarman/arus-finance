import { zodResolver } from '@hookform/resolvers/zod'
import { useEffect, useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from 'zod'
import { TYPE_META } from '@/components/money'
import { Button } from '@/components/ui/button'
import {
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@/components/ui/field'
import { isIsoDate, todayInJakarta } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import { parseAmountInput } from '@/lib/money'
import { cn } from '@/lib/utils'
import type { Account, Category, Transaction, TransactionType } from '@/types/database'
import { useCreateTransaction, useUpdateTransaction, type TransactionInput } from './api'

const TYPES: TransactionType[] = ['expense', 'income', 'transfer']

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
  onDone,
}: {
  workspaceId: string
  userId: string
  accounts: Account[]
  categories: Category[]
  existing?: Transaction
  defaultDate?: string
  onDone: () => void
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
          amount: String(existing.amount),
          occurred_on: existing.occurred_on,
          account_id: existing.account_id,
          transfer_account_id: existing.transfer_account_id ?? '',
          category_id: existing.category_id ?? '',
          payee: existing.payee ?? '',
          note: existing.note ?? '',
        }
      : {
          type: 'expense',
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
      }
      onDone()
    } catch (err) {
      setSubmitError(messageFor(err, 'Could not save this transaction.'))
    }
  }

  const errors = form.formState.errors

  return (
    <form className="space-y-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <fieldset>
        <legend className="text-ink mb-1.5 text-sm font-medium">Type</legend>
        <div className="bg-surface-sunken grid grid-cols-3 gap-1 rounded-[--radius-control] p-1">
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
                  'flex h-9 items-center justify-center gap-1.5 rounded-md text-sm font-medium transition-colors',
                  selected
                    ? 'bg-surface-raised text-ink shadow-xs'
                    : 'text-ink-soft hover:text-ink',
                )}
              >
                <meta.icon className={cn('size-4', selected && meta.text)} aria-hidden />
                {meta.label}
              </button>
            )
          })}
        </div>
      </fieldset>

      <Field label="Amount" required error={errors.amount?.message} hint="Whole rupiah, e.g. 150000 or 150.000">
        {(p) => (
          <Input
            {...p}
            {...form.register('amount')}
            inputMode="numeric"
            autoComplete="off"
            placeholder="0"
            className="tnum text-lg font-semibold"
          />
        )}
      </Field>

      <Field label="Date" required error={errors.occurred_on?.message}>
        {(p) => <Input {...p} type="date" max={todayInJakarta()} {...form.register('occurred_on')} />}
      </Field>

      <Field
        label={type === 'transfer' ? 'From account' : 'Account'}
        required
        error={errors.account_id?.message}
      >
        {(p) => (
          <Controller
            control={form.control}
            name="account_id"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger {...p}>
                  <SelectValue placeholder="Choose an account" />
                </SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        )}
      </Field>

      {type === 'transfer' ? (
        <Field label="To account" required error={errors.transfer_account_id?.message}>
          {(p) => (
            <Controller
              control={form.control}
              name="transfer_account_id"
              render={({ field }) => (
                <Select value={field.value ?? ''} onValueChange={field.onChange}>
                  <SelectTrigger {...p}>
                    <SelectValue placeholder="Choose an account" />
                  </SelectTrigger>
                  <SelectContent>
                    {accounts
                      .filter((a) => a.id !== accountId)
                      .map((a) => (
                        <SelectItem key={a.id} value={a.id}>
                          {a.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              )}
            />
          )}
        </Field>
      ) : (
        <Field label="Category" required error={errors.category_id?.message}>
          {(p) => (
            <Controller
              control={form.control}
              name="category_id"
              render={({ field }) => (
                <Select value={field.value ?? ''} onValueChange={field.onChange}>
                  <SelectTrigger {...p}>
                    <SelectValue placeholder="Choose a category" />
                  </SelectTrigger>
                  <SelectContent>
                    {relevantCategories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          )}
        </Field>
      )}

      <Field label={type === 'income' ? 'Source' : 'Payee'} error={errors.payee?.message}>
        {(p) => <Input {...p} {...form.register('payee')} placeholder="Optional" autoComplete="off" />}
      </Field>

      <Field label="Note" error={errors.note?.message}>
        {(p) => <Textarea {...p} {...form.register('note')} placeholder="Optional" rows={2} />}
      </Field>

      {submitError ? (
        <p role="alert" className="text-expense text-sm font-medium">
          {submitError}
        </p>
      ) : null}

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={busy}>
          {existing ? 'Save changes' : 'Add transaction'}
        </Button>
      </div>
    </form>
  )
}
