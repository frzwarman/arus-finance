import { CopyPlus, Pencil, Target, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { useMonth } from '@/app/month'
import { Money } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card, CardBody } from '@/components/ui/card'
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/dialog'
import { Badge, EmptyState, ErrorState, ListSkeleton, ProgressBar } from '@/components/ui/feedback'
import {
  Field,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/field'
import { useSession, useWorkspace } from '@/features/auth/session'
import { useCategories } from '@/features/categories/api'
import { addMonths, formatMonth } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import { formatAmount, parseAmountInput, percentOf } from '@/lib/money'
import {
  useBudgets,
  useCopyPreviousBudgets,
  useDeleteBudget,
  useSetBudget,
  useUpdateBudget,
  type BudgetRow,
} from './api'

export function BudgetsPage() {
  const { active, canWrite } = useWorkspace()
  const { userId } = useSession()
  const { month } = useMonth()
  const workspaceId = active?.id ?? ''

  const budgets = useBudgets(workspaceId, month)
  const categories = useCategories(workspaceId)
  const copyPrevious = useCopyPreviousBudgets(workspaceId, month)
  const remove = useDeleteBudget(workspaceId, month)

  const [editing, setEditing] = useState<BudgetRow | 'new' | null>(null)
  const [deleting, setDeleting] = useState<BudgetRow | null>(null)

  const budgeted = (budgets.data ?? []).reduce((sum, b) => sum + b.amount, 0)
  const spent = (budgets.data ?? []).reduce((sum, b) => sum + b.spent, 0)
  const used = (budgets.data ?? []).filter((b) => b.spent >= b.amount).length

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-ink text-xl font-semibold tracking-tight">Budgets</h1>
          <p className="text-ink-soft text-sm">
            {formatMonth(month)} · transfers between your own accounts are never counted as spending.
          </p>
        </div>
        {canWrite ? (
          <div className="flex gap-2">
            <Button
              variant="secondary"
              loading={copyPrevious.isPending}
              onClick={() => {
                copyPrevious.mutate(undefined, {
                  onSuccess: (count) =>
                    toast.success(
                      count === 0
                        ? `Nothing to copy from ${formatMonth(addMonths(month, -1))}`
                        : `Copied ${count} budget${count === 1 ? '' : 's'}`,
                    ),
                  onError: (error) => toast.error(messageFor(error)),
                })
              }}
            >
              <CopyPlus className="size-4" aria-hidden /> Copy last month
            </Button>
            <Button variant="primary" onClick={() => setEditing('new')}>
              Set a budget
            </Button>
          </div>
        ) : null}
      </div>

      {budgets.data && budgets.data.length > 0 ? (
        <Card>
          <CardBody className="grid gap-3 pt-4 sm:grid-cols-3">
            <Summary label="Budgeted" value={budgeted} />
            <Summary label="Spent" value={spent} />
            <div>
              <p className="text-ink-soft text-xs font-medium">Categories over budget</p>
              <p className="text-ink mt-1 text-lg font-semibold">
                {used} <span className="text-ink-soft text-sm font-normal">of {budgets.data.length}</span>
              </p>
            </div>
          </CardBody>
        </Card>
      ) : null}

      {budgets.isPending ? <ListSkeleton /> : null}
      {budgets.error ? (
        <ErrorState message={messageFor(budgets.error)} onRetry={() => void budgets.refetch()} />
      ) : null}
      {budgets.data?.length === 0 ? (
        <EmptyState
          icon={Target}
          title={`No budgets for ${formatMonth(month)}`}
          body="Pick an expense category and a monthly limit. Progress updates as you record expenses."
          action={
            canWrite ? (
              <Button variant="primary" onClick={() => setEditing('new')}>
                Set a budget
              </Button>
            ) : undefined
          }
        />
      ) : null}

      <div className="grid gap-3 md:grid-cols-2">
        {budgets.data?.map((budget) => {
          const pct = percentOf(budget.spent, budget.amount)
          const remaining = budget.amount - budget.spent
          const over = pct >= 100
          const near = !over && pct >= 80
          return (
            <Card key={budget.budgetId}>
              <CardBody className="pt-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-ink truncate text-sm font-semibold">{budget.categoryName}</p>
                    <p className="text-ink-soft mt-0.5 text-xs">
                      <Money value={budget.spent} /> of <Money value={budget.amount} />
                    </p>
                  </div>
                  {canWrite ? (
                    <div className="flex shrink-0 gap-1">
                      <Button
                        variant="ghost"
                        size="iconSm"
                        aria-label={`Edit budget for ${budget.categoryName}`}
                        onClick={() => setEditing(budget)}
                      >
                        <Pencil className="size-4" aria-hidden />
                      </Button>
                      <Button
                        variant="ghost"
                        size="iconSm"
                        aria-label={`Remove budget for ${budget.categoryName}`}
                        onClick={() => setDeleting(budget)}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                  ) : null}
                </div>

                <div className="mt-3">
                  <ProgressBar
                    value={pct}
                    tone={over ? 'expense' : near ? 'warn' : 'accent'}
                    label={`${budget.categoryName}: ${pct}% of budget used`}
                  />
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-ink-soft tnum text-xs">{pct}% used</span>
                  <Badge tone={over ? 'expense' : near ? 'warn' : 'neutral'}>
                    {over ? (
                      <>
                        Over by <Money value={-remaining} />
                      </>
                    ) : (
                      <>
                        <Money value={remaining} /> left{near ? ' · approaching limit' : ''}
                      </>
                    )}
                  </Badge>
                </div>
              </CardBody>
            </Card>
          )
        })}
      </div>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent
          title={editing === 'new' ? 'Set a budget' : 'Edit budget'}
          description={`Monthly limit for ${formatMonth(month)}.`}
        >
          {editing ? (
            <BudgetForm
              workspaceId={workspaceId}
              userId={userId ?? ''}
              month={month}
              budget={editing === 'new' ? null : editing}
              takenCategoryIds={(budgets.data ?? []).map((b) => b.categoryId)}
              categories={(categories.data ?? []).filter((c) => c.kind === 'expense')}
              onDone={() => setEditing(null)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Remove this budget?"
        body={
          deleting
            ? `The budget for ${deleting.categoryName} in ${formatMonth(month)} will be removed. Your transactions are not affected.`
            : ''
        }
        confirmLabel="Remove budget"
        loading={remove.isPending}
        onConfirm={() => {
          if (!deleting) return
          remove.mutate(deleting.budgetId, {
            onSuccess: () => {
              toast.success('Budget removed')
              setDeleting(null)
            },
            onError: (error) => toast.error(messageFor(error)),
          })
        }}
      />
    </div>
  )
}

function Summary({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-ink-soft text-xs font-medium">{label}</p>
      <p className="text-ink mt-1 text-lg font-semibold">
        <Money value={value} />
      </p>
    </div>
  )
}

function BudgetForm({
  workspaceId,
  userId,
  month,
  budget,
  categories,
  takenCategoryIds,
  onDone,
}: {
  workspaceId: string
  userId: string
  month: string
  budget: BudgetRow | null
  categories: { id: string; name: string }[]
  takenCategoryIds: string[]
  onDone: () => void
}) {
  const create = useSetBudget(workspaceId, userId, month)
  const update = useUpdateBudget(workspaceId, month)

  const available = budget
    ? categories
    : categories.filter((c) => !takenCategoryIds.includes(c.id))

  const [categoryId, setCategoryId] = useState(budget?.categoryId ?? available[0]?.id ?? '')
  const [amount, setAmount] = useState(budget ? formatAmount(budget.amount) : '')
  const [error, setError] = useState<string | null>(null)
  const pending = create.isPending || update.isPending

  if (!budget && available.length === 0) {
    return (
      <p className="text-ink-soft text-sm">
        Every expense category already has a budget this month. Edit one instead.
      </p>
    )
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        const parsed = parseAmountInput(amount)
        if (!parsed.ok) return setError(parsed.error)
        if (!categoryId) return setError('Choose a category')
        setError(null)

        const onError = (err: unknown) => setError(messageFor(err))
        if (budget) {
          update.mutate(
            { id: budget.budgetId, amount: parsed.value, updatedAt: budget.updatedAt },
            {
              onSuccess: () => {
                toast.success('Budget updated')
                onDone()
              },
              onError,
            },
          )
        } else {
          create.mutate(
            { categoryId, amount: parsed.value },
            {
              onSuccess: () => {
                toast.success('Budget set')
                onDone()
              },
              onError,
            },
          )
        }
      }}
    >
      <Field label="Category" hint={budget ? 'A budget stays with its category.' : undefined}>
        {(props) => (
          <Select value={categoryId} onValueChange={setCategoryId} disabled={Boolean(budget)}>
            <SelectTrigger {...props}>
              <SelectValue placeholder="Choose a category" />
            </SelectTrigger>
            <SelectContent>
              {available.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </Field>

      <Field label="Monthly limit" hint="Whole rupiah." error={error ?? undefined}>
        {(props) => (
          <Input
            {...props}
            inputMode="numeric"
            autoComplete="off"
            placeholder="1.500.000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        )}
      </Field>

      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" loading={pending}>
          {budget ? 'Save budget' : 'Set budget'}
        </Button>
      </div>
    </form>
  )
}
