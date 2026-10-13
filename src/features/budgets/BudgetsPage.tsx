import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  CopyPlus,
  Pencil,
  Plus,
  Target,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { useMonth } from '@/app/month'
import { Money } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import { ConfirmDialog, Dialog, DialogContent } from '@/components/ui/dialog'
import { EmptyState, ErrorState, ProgressBar, Skeleton } from '@/components/ui/feedback'
import {
  AmountInput,
  Field,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/field'
import { PageHeader } from '@/components/ui/page'
import { IconTile } from '@/components/ui/tile'
import { useSession, useWorkspace } from '@/features/auth/session'
import { useCategories } from '@/features/categories/api'
import { categoryVisual } from '@/features/categories/visual'
import { addMonths, formatMonth } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import { formatAmount, formatIDR, parseAmountInput, percentOf } from '@/lib/money'
import { cn } from '@/lib/utils'
import type { Category } from '@/types/database'
import {
  useBudgets,
  useCopyPreviousBudgets,
  useDeleteBudget,
  useSetBudget,
  useUpdateBudget,
  type BudgetRow,
} from './api'
import { budgetState, type BudgetState } from './state'

/** How each state looks. The words and the icon say it; colour only repeats it. */
const STATE_LOOK: Record<
  BudgetState,
  { bar: 'accent' | 'warn' | 'expense'; ring: string; text: string; icon: LucideIcon }
> = {
  ok: { bar: 'accent', ring: 'stroke-accent', text: 'text-ink-soft', icon: CheckCircle2 },
  close: { bar: 'warn', ring: 'stroke-warn', text: 'text-warn', icon: AlertCircle },
  over: { bar: 'expense', ring: 'stroke-expense', text: 'text-expense', icon: AlertTriangle },
}

export function BudgetsPage() {
  const { active, canWrite } = useWorkspace()
  const { userId } = useSession()
  const { month } = useMonth()
  const workspaceId = active?.id ?? ''
  const monthName = formatMonth(month)

  const budgets = useBudgets(workspaceId, month)
  // Archived too: a budget keeps its tile after its category is archived.
  const categories = useCategories(workspaceId, { includeArchived: true })
  const copyPrevious = useCopyPreviousBudgets(workspaceId, month)
  const remove = useDeleteBudget(workspaceId, month)

  const [editing, setEditing] = useState<BudgetRow | 'new' | null>(null)
  const [deleting, setDeleting] = useState<BudgetRow | null>(null)

  // Waits for the categories as well, so tiles never flash from a placeholder.
  const loading = budgets.isPending || categories.isPending
  const rows = loading ? [] : (budgets.data ?? [])
  const categoryById = new Map((categories.data ?? []).map((c) => [c.id, c]))

  const setButton = canWrite ? (
    <Button variant="primary" onClick={() => setEditing('new')}>
      <Plus aria-hidden /> Set a budget
    </Button>
  ) : undefined

  return (
    <div className="space-y-6">
      <PageHeader
        title="Budgets"
        subtitle={`${monthName}. Transfers between your own accounts never count as spending.`}
        actions={
          canWrite ? (
            <>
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
              {setButton}
            </>
          ) : undefined
        }
      />

      {rows.length > 0 ? <Summary rows={rows} /> : null}

      {loading ? <CardSkeletons /> : null}
      {budgets.error ? (
        <ErrorState message={messageFor(budgets.error)} onRetry={() => void budgets.refetch()} />
      ) : null}
      {!loading && budgets.data?.length === 0 ? (
        <Card>
          <EmptyState
            icon={Target}
            title={`No budgets for ${monthName}`}
            body="Pick an expense category and a monthly limit. Progress updates as you record expenses."
            action={setButton}
          />
        </Card>
      ) : null}

      {rows.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((budget) => (
            <BudgetCard
              key={budget.budgetId}
              budget={budget}
              category={categoryById.get(budget.categoryId)}
              canWrite={canWrite}
              onEdit={() => setEditing(budget)}
              onRemove={() => setDeleting(budget)}
            />
          ))}
        </div>
      ) : null}

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent
          title={editing === 'new' ? 'Set a budget' : 'Edit budget'}
          description={`Monthly limit for ${monthName}.`}
        >
          {editing ? (
            <BudgetForm
              workspaceId={workspaceId}
              userId={userId ?? ''}
              month={month}
              budget={editing === 'new' ? null : editing}
              takenCategoryIds={(budgets.data ?? []).map((b) => b.categoryId)}
              categories={(categories.data ?? []).filter(
                (c) => c.kind === 'expense' && c.archived_at === null,
              )}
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
            ? `The budget for ${deleting.categoryName} in ${monthName} will be removed. Your transactions are not affected.`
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

/** The month at a glance: a ring for the whole and three figures. */
function Summary({ rows }: { rows: BudgetRow[] }) {
  const budgeted = rows.reduce((sum, b) => sum + b.amount, 0)
  const spent = rows.reduce((sum, b) => sum + b.spent, 0)
  const states = rows.map((b) => budgetState(b.spent, b.amount))
  const over = states.filter((s) => s === 'over').length
  const tone: BudgetState = over > 0 ? 'over' : states.includes('close') ? 'close' : 'ok'
  const pct = percentOf(spent, budgeted)

  return (
    <Card className="flex items-center gap-4 p-4 sm:p-5 md:gap-8">
      <div className="flex shrink-0 items-end">
        <Ring
          pct={pct}
          tone={tone}
          label={`${pct}% of your budgets spent: ${formatIDR(spent)} of ${formatIDR(budgeted)}`}
        />
      </div>
      <dl className="grid min-w-0 flex-1 gap-2.5 md:grid-cols-3 md:gap-4">
        <Figure label="Budgeted">
          <Money value={budgeted} />
        </Figure>
        <Figure label="Spent">
          <Money value={spent} />
        </Figure>
        <Figure label="Over budget">
          {over > 0 ? <AlertTriangle className="text-expense size-4 shrink-0" aria-hidden /> : null}
          <span>{over}</span>
          <span className="text-ink-soft font-semibold">of {rows.length}</span>
        </Figure>
      </dl>
    </Card>
  )
}

const RADIUS = 43
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

function Ring({ pct, tone, label }: { pct: number; tone: BudgetState; label: string }) {
  const filled = Math.min(pct, 100) / 100
  return (
    <div role="img" aria-label={label} className="relative grid size-24 shrink-0 place-items-center">
      <svg viewBox="0 0 96 96" className="absolute inset-0 size-full" aria-hidden>
        <circle cx="48" cy="48" r={RADIUS} fill="none" strokeWidth="10" className="stroke-surface-sunken" />
        {/* Nothing at 0%: a zero-length dash with round caps still draws a dot. */}
        {filled > 0 ? (
          <circle
            cx="48"
            cy="48"
            r={RADIUS}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={CIRCUMFERENCE * (1 - filled)}
            transform="rotate(-90 48 48)"
            className={cn('ease-swift transition-[stroke-dashoffset] duration-500', STATE_LOOK[tone].ring)}
          />
        ) : null}
      </svg>
      <span className="relative text-center">
        <span className="text-ink tnum block text-xl leading-none font-extrabold">{pct}%</span>
        <span className="text-ink-soft mt-1 block text-[11px] leading-none font-semibold">spent</span>
      </span>
    </div>
  )
}

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-ink-soft text-xs font-semibold">{label}</dt>
      <dd className="text-ink tnum mt-0.5 flex items-center gap-1 text-[15px] leading-tight font-extrabold md:text-lg">
        {children}
      </dd>
    </div>
  )
}

function BudgetCard({
  budget,
  category,
  canWrite,
  onEdit,
  onRemove,
}: {
  budget: BudgetRow
  category: Category | undefined
  canWrite: boolean
  onEdit: () => void
  onRemove: () => void
}) {
  const state = budgetState(budget.spent, budget.amount)
  const look = STATE_LOOK[state]
  const pct = percentOf(budget.spent, budget.amount)
  const left = budget.amount - budget.spent
  const visual = category ? categoryVisual(category) : null

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-center gap-3">
        {visual ? (
          <IconTile icon={visual.icon} tone={visual.tone} color={visual.color} />
        ) : (
          <IconTile icon={Target} tone="slate" />
        )}
        <div className="min-w-0 flex-1">
          <CardTitle className="truncate">{budget.categoryName}</CardTitle>
          {/* Never truncated: a cut-off amount is a wrong amount. */}
          <p className="text-ink-soft tnum mt-0.5 text-sm">
            <Money value={budget.spent} className="text-ink font-bold" /> of{' '}
            <Money value={budget.amount} />
          </p>
        </div>
      </div>

      <div className="mt-4">
        <ProgressBar value={pct} tone={look.bar} label={`${budget.categoryName}: ${pct}% of budget used`} />
      </div>

      {/* Actions live down here so the amounts above get the card's full width. */}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <p className={cn('flex min-w-0 items-center gap-1.5 text-sm font-bold', look.text)}>
          <look.icon className="size-4 shrink-0" aria-hidden />
          {state === 'over' ? (
            <span>
              Over by <Money value={-left} />
            </span>
          ) : (
            <span>
              <Money value={left} /> left{state === 'close' ? ', almost there' : ''}
            </span>
          )}
        </p>
        {canWrite ? (
          <div className="-my-1.5 -mr-2 flex shrink-0 gap-1">
            <Button
              variant="ghost"
              size="iconSm"
              aria-label={`Edit budget for ${budget.categoryName}`}
              onClick={onEdit}
            >
              <Pencil className="size-4" aria-hidden />
            </Button>
            <Button
              variant="ghost"
              size="iconSm"
              aria-label={`Remove budget for ${budget.categoryName}`}
              onClick={onRemove}
            >
              <Trash2 className="size-4" aria-hidden />
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  )
}

/** Shaped like the budget cards, so nothing jumps when they land. */
function CardSkeletons() {
  return (
    <div className="grid gap-4 md:grid-cols-2" role="status" aria-label="Loading">
      {[0, 1, 2, 3].map((i) => (
        <Card key={i} className="p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <Skeleton className="rounded-tile size-11 shrink-0" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-3.5 w-1/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
          <Skeleton className="mt-4 h-2.5 rounded-full" />
          <Skeleton className="mt-3 h-3 w-2/5" />
        </Card>
      ))}
      <span className="sr-only">Loading</span>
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
          <AmountInput
            {...props}
            placeholder="1.500.000"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        )}
      </Field>

      <div className="flex gap-2 pt-1">
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" size="lg" className="flex-1" loading={pending}>
          {budget ? 'Save budget' : 'Set budget'}
        </Button>
      </div>
    </form>
  )
}
