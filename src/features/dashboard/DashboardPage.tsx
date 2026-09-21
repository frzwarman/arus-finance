import { Link } from '@tanstack/react-router'
import { ArrowRight, ListOrdered, Target, Wallet } from 'lucide-react'
import { useMemo } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useMonth } from '@/app/month'
import { Money, TYPE_META, TypedAmount } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge, EmptyState, ErrorState, ProgressBar, Skeleton } from '@/components/ui/feedback'
import { useAccounts } from '@/features/accounts/api'
import { useWorkspace } from '@/features/auth/session'
import { useBudgets } from '@/features/budgets/api'
import { useCategories } from '@/features/categories/api'
import { useMonthlySeries, useSpendingByCategory } from '@/features/reports/api'
import { useTransactionTotals, useTransactions, type TxFilters } from '@/features/transactions/api'
import { formatDate, formatMonth, monthRange } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import { formatCompact, formatIDR, percentOf } from '@/lib/money'

const FALLBACK_COLORS = ['#0d9488', '#0ea5e9', '#f59e0b', '#ef4444', '#8b5cf6', '#22c55e', '#64748b']

export function DashboardPage() {
  const { active } = useWorkspace()
  const { month } = useMonth()
  const workspaceId = active?.id ?? ''
  const range = monthRange(month)

  const filters = useMemo<TxFilters>(
    () => ({
      from: range.from,
      to: range.to,
      type: null,
      accountId: null,
      categoryId: null,
      search: '',
      sort: 'date_desc',
    }),
    [range.from, range.to],
  )

  const accounts = useAccounts(workspaceId)
  const totals = useTransactionTotals(workspaceId, filters)
  const recent = useTransactions(workspaceId, filters, 0)
  const spending = useSpendingByCategory(workspaceId, range.from, range.to)
  const series = useMonthlySeries(workspaceId, 6, range.from)
  const budgets = useBudgets(workspaceId, month)
  const categories = useCategories(workspaceId, { includeArchived: true })

  const netWorth = (accounts.data ?? []).reduce((sum, a) => sum + a.balance, 0)
  const accountName = new Map((accounts.data ?? []).map((a) => [a.id, a.name]))
  const categoryName = new Map((categories.data ?? []).map((c) => [c.id, c.name]))

  const fatal = accounts.error ?? totals.error
  if (fatal) {
    return (
      <ErrorState
        title="Could not load your dashboard"
        message={messageFor(fatal)}
        onRetry={() => {
          void accounts.refetch()
          void totals.refetch()
        }}
      />
    )
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-ink text-xl font-semibold tracking-tight">{active?.name}</h1>
        <p className="text-ink-soft text-sm">{formatMonth(month)}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total balance" value={netWorth} loading={accounts.isPending} emphasis />
        <Stat label="Income" value={totals.data?.income} loading={totals.isPending} tone="text-income" />
        <Stat label="Expenses" value={totals.data?.expense} loading={totals.isPending} tone="text-expense" />
        <Stat
          label="Net"
          value={totals.data?.net}
          loading={totals.isPending}
          tone={totals.data && totals.data.net < 0 ? 'text-expense' : 'text-income'}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Income and expenses</CardTitle>
            <Badge>Last 6 months</Badge>
          </CardHeader>
          <CardBody>
            {series.isPending ? (
              <Skeleton className="h-56 w-full" />
            ) : series.error ? (
              <ErrorState message={messageFor(series.error)} onRetry={() => void series.refetch()} />
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={series.data} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                    <CartesianGrid vertical={false} strokeOpacity={0.15} />
                    <XAxis
                      dataKey="month"
                      tickFormatter={(v: string) => formatMonth(v).slice(0, 3)}
                      tickLine={false}
                      axisLine={false}
                      fontSize={12}
                    />
                    <YAxis
                      tickFormatter={(v: number) => formatCompact(v)}
                      tickLine={false}
                      axisLine={false}
                      fontSize={12}
                      width={60}
                    />
                    <Tooltip
                      formatter={(value: unknown, name: unknown) =>
                        [formatIDR(Number(value)), name === 'income' ? 'Income' : 'Expense'] as [
                          string,
                          string,
                        ]
                      }
                      labelFormatter={(label: unknown) => formatMonth(String(label))}
                      contentStyle={{ fontSize: 12, borderRadius: 8 }}
                    />
                    <Bar dataKey="income" name="income" fill="#0d9488" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="expense" name="expense" fill="#ef4444" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
            <p className="text-ink-faint mt-2 text-xs">
              Left bar of each pair is income, right bar is expenses. Hover for exact figures.
            </p>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Accounts</CardTitle>
            <Button variant="link" size="sm" asChild>
              <Link to="/accounts">
                All <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </Button>
          </CardHeader>
          <CardBody className="space-y-2">
            {accounts.isPending ? <Skeleton className="h-32 w-full" /> : null}
            {accounts.data?.length === 0 ? (
              <EmptyState
                icon={Wallet}
                title="No accounts yet"
                body="Add an account to start tracking money."
                action={
                  <Button variant="primary" size="sm" asChild>
                    <Link to="/accounts">Add account</Link>
                  </Button>
                }
              />
            ) : null}
            {accounts.data?.slice(0, 7).map((account) => (
              <div key={account.id} className="flex items-center justify-between gap-3">
                <span className="text-ink truncate text-sm">{account.name}</span>
                <Money value={account.balance} className="text-ink text-sm font-medium" />
              </div>
            ))}
          </CardBody>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Recent transactions</CardTitle>
            <Button variant="link" size="sm" asChild>
              <Link to="/transactions">
                All <ArrowRight className="size-3.5" aria-hidden />
              </Link>
            </Button>
          </CardHeader>
          <CardBody>
            {recent.isPending ? <Skeleton className="h-40 w-full" /> : null}
            {recent.data?.rows.length === 0 ? (
              <EmptyState
                icon={ListOrdered}
                title="Nothing recorded this month"
                body="Use Add transaction to record income, an expense, or a transfer."
              />
            ) : null}
            <ul className="divide-line divide-y">
              {recent.data?.rows.slice(0, 6).map((tx) => {
                const meta = TYPE_META[tx.type]
                return (
                  <li key={tx.id} className="flex items-center gap-3 py-2.5">
                    <span
                      className={`bg-surface-sunken grid size-8 shrink-0 place-items-center rounded-lg ${meta.text}`}
                    >
                      <meta.icon className="size-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-ink truncate text-sm font-medium">{tx.payee || meta.label}</p>
                      <p className="text-ink-soft truncate text-xs">
                        {formatDate(tx.occurred_on)} ·{' '}
                        {tx.type === 'transfer'
                          ? `${accountName.get(tx.account_id) ?? '—'} → ${
                              accountName.get(tx.transfer_account_id ?? '') ?? '—'
                            }`
                          : (categoryName.get(tx.category_id ?? '') ?? 'Uncategorised')}
                      </p>
                    </div>
                    <TypedAmount type={tx.type} amount={tx.amount} className="text-sm" />
                  </li>
                )
              })}
            </ul>
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Where it went</CardTitle>
          </CardHeader>
          <CardBody>
            {spending.isPending ? <Skeleton className="h-40 w-full" /> : null}
            {spending.data?.length === 0 ? (
              <p className="text-ink-soft py-8 text-center text-sm">No expenses yet this month.</p>
            ) : null}
            {spending.data && spending.data.length > 0 ? (
              <>
                <div className="h-40">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={spending.data}
                        dataKey="total"
                        nameKey="name"
                        innerRadius="55%"
                        outerRadius="85%"
                        strokeWidth={0}
                      >
                        {spending.data.map((slice, i) => (
                          <Cell key={slice.categoryId} fill={sliceColor(slice.color, i)} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: unknown, name: unknown) =>
                          [formatIDR(Number(value)), String(name)] as [string, string]
                        }
                        contentStyle={{ fontSize: 12, borderRadius: 8 }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <ul className="mt-3 space-y-1.5">
                  {spending.data.slice(0, 5).map((slice, i) => (
                    <li key={slice.categoryId} className="flex items-center gap-2 text-sm">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: sliceColor(slice.color, i) }}
                        aria-hidden
                      />
                      <span className="text-ink-soft flex-1 truncate">{slice.name}</span>
                      <Money value={slice.total} className="text-ink text-xs font-medium" />
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Budgets</CardTitle>
          <Button variant="link" size="sm" asChild>
            <Link to="/budgets">
              All <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </Button>
        </CardHeader>
        <CardBody>
          {budgets.isPending ? <Skeleton className="h-24 w-full" /> : null}
          {budgets.data?.length === 0 ? (
            <EmptyState
              icon={Target}
              title="No budgets for this month"
              body="Set a monthly limit per expense category to track progress here."
              action={
                <Button variant="primary" size="sm" asChild>
                  <Link to="/budgets">Set budgets</Link>
                </Button>
              }
            />
          ) : null}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {budgets.data?.slice(0, 6).map((budget) => {
              const pct = percentOf(budget.spent, budget.amount)
              const state = pct >= 100 ? 'Over budget' : pct >= 80 ? 'Approaching limit' : 'On track'
              return (
                <div key={budget.budgetId}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-ink truncate text-sm font-medium">{budget.categoryName}</span>
                    <span className="text-ink-soft tnum text-xs">{pct}%</span>
                  </div>
                  <div className="mt-1.5">
                    <ProgressBar
                      value={pct}
                      tone={pct >= 100 ? 'expense' : pct >= 80 ? 'warn' : 'accent'}
                      label={`${budget.categoryName}: ${pct}% of budget used`}
                    />
                  </div>
                  <p className="text-ink-soft mt-1 text-xs">
                    <Money value={budget.spent} /> of <Money value={budget.amount} /> · {state}
                  </p>
                </div>
              )
            })}
          </div>
        </CardBody>
      </Card>
    </div>
  )
}

function sliceColor(color: string | null, index: number): string {
  return color ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length] ?? '#64748b'
}

function Stat({
  label,
  value,
  loading,
  tone,
  emphasis,
}: {
  label: string
  value: number | undefined
  loading: boolean
  tone?: string
  emphasis?: boolean
}) {
  return (
    <Card className="p-4">
      <p className="text-ink-soft text-xs font-medium">{label}</p>
      {loading || value === undefined ? (
        <Skeleton className="mt-2 h-7 w-28" />
      ) : (
        <p className={`mt-1 font-semibold ${emphasis ? 'text-xl' : 'text-lg'} ${tone ?? 'text-ink'}`}>
          <Money value={value} />
        </p>
      )}
    </Card>
  )
}
