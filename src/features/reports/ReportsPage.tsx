import { Download } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useMonth } from '@/app/month'
import { Money } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ErrorState, Skeleton } from '@/components/ui/feedback'
import { Field, Input } from '@/components/ui/field'
import { useAccounts } from '@/features/accounts/api'
import { useWorkspace } from '@/features/auth/session'
import { useCategories } from '@/features/categories/api'
import {
  fetchAllTransactions,
  useTransactionTotals,
  type TxFilters,
} from '@/features/transactions/api'
import { exportTransactions } from '@/features/transactions/export'
import { formatMonth, isIsoDate, monthRange } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import { formatCompact, formatIDR, percentOf } from '@/lib/money'
import { useMonthlySeries, useSpendingByCategory } from './api'

const FALLBACK_COLORS = ['#0d9488', '#0ea5e9', '#f59e0b', '#ef4444', '#8b5cf6', '#22c55e', '#64748b']

export function ReportsPage() {
  const { active } = useWorkspace()
  const { month } = useMonth()
  const workspaceId = active?.id ?? ''
  const initial = monthRange(month)

  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [exporting, setExporting] = useState(false)

  const valid = isIsoDate(from) && isIsoDate(to) && from <= to
  const range = valid ? { from, to } : initial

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

  const totals = useTransactionTotals(workspaceId, filters)
  const spending = useSpendingByCategory(workspaceId, range.from, range.to)
  const series = useMonthlySeries(workspaceId, 12, range.to)
  const accounts = useAccounts(workspaceId, { includeArchived: true })
  const categories = useCategories(workspaceId, { includeArchived: true })

  const spendTotal = (spending.data ?? []).reduce((sum, s) => sum + s.total, 0)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-ink text-xl font-semibold tracking-tight">Reports</h1>
          <p className="text-ink-soft text-sm">
            Figures cover every transaction in the range, dated in Asia/Jakarta.
          </p>
        </div>
        <Button
          variant="secondary"
          loading={exporting}
          onClick={async () => {
            setExporting(true)
            try {
              const rows = await fetchAllTransactions(workspaceId, filters)
              exportTransactions(rows, accounts.data ?? [], categories.data ?? [], active?.name ?? 'arus')
              toast.success(`Exported ${rows.length} transaction${rows.length === 1 ? '' : 's'}`)
            } catch (error) {
              toast.error(messageFor(error))
            } finally {
              setExporting(false)
            }
          }}
        >
          <Download className="size-4" aria-hidden /> Export CSV
        </Button>
      </div>

      <Card>
        <CardBody className="grid gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="From">
            {(props) => (
              <Input {...props} type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
            )}
          </Field>
          <Field
            label="To"
            error={valid ? undefined : 'Enter a valid range, with the start on or before the end.'}
          >
            {(props) => (
              <Input {...props} type="date" value={to} onChange={(e) => setTo(e.target.value)} />
            )}
          </Field>
          <div className="flex items-end">
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => {
                setFrom(initial.from)
                setTo(initial.to)
              }}
            >
              {formatMonth(month)}
            </Button>
          </div>
          <div className="flex items-end">
            <p className="text-ink-soft text-xs">
              {totals.data ? `${totals.data.count} transaction${totals.data.count === 1 ? '' : 's'}` : '—'}
            </p>
          </div>
        </CardBody>
      </Card>

      {totals.error ? (
        <ErrorState message={messageFor(totals.error)} onRetry={() => void totals.refetch()} />
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <Figure label="Income" value={totals.data?.income} loading={totals.isPending} tone="text-income" />
        <Figure label="Expenses" value={totals.data?.expense} loading={totals.isPending} tone="text-expense" />
        <Figure
          label="Net"
          value={totals.data?.net}
          loading={totals.isPending}
          tone={totals.data && totals.data.net < 0 ? 'text-expense' : 'text-income'}
        />
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Monthly trend</CardTitle>
            <CardDescription>The 12 months ending {formatMonth(range.to)}.</CardDescription>
          </div>
        </CardHeader>
        <CardBody>
          {series.isPending ? (
            <Skeleton className="h-64 w-full" />
          ) : series.error ? (
            <ErrorState message={messageFor(series.error)} onRetry={() => void series.refetch()} />
          ) : (
            <div className="h-64">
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
                  <Legend formatter={(value: unknown) => (value === 'income' ? 'Income' : 'Expense')} />
                  <Bar dataKey="income" name="income" fill="#0d9488" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expense" name="expense" fill="#ef4444" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Spending by category</CardTitle>
            <CardDescription>Expenses only. Transfers are excluded.</CardDescription>
          </div>
        </CardHeader>
        <CardBody>
          {spending.isPending ? <Skeleton className="h-56 w-full" /> : null}
          {spending.error ? (
            <ErrorState message={messageFor(spending.error)} onRetry={() => void spending.refetch()} />
          ) : null}
          {spending.data?.length === 0 ? (
            <p className="text-ink-soft py-8 text-center text-sm">No expenses in this range.</p>
          ) : null}
          {spending.data && spending.data.length > 0 ? (
            <div className="grid gap-4 lg:grid-cols-[220px_1fr] lg:items-center">
              <div className="h-52">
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

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <caption className="sr-only">Spending by category for the selected range</caption>
                  <thead>
                    <tr className="text-ink-soft border-line border-b text-left text-xs">
                      <th scope="col" className="py-2 font-medium">
                        Category
                      </th>
                      <th scope="col" className="py-2 text-right font-medium">
                        Amount
                      </th>
                      <th scope="col" className="py-2 text-right font-medium">
                        Share
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-line divide-y">
                    {spending.data.map((slice, i) => (
                      <tr key={slice.categoryId}>
                        <th scope="row" className="py-2 text-left font-normal">
                          <span className="flex items-center gap-2">
                            <span
                              className="size-2.5 shrink-0 rounded-full"
                              style={{ background: sliceColor(slice.color, i) }}
                              aria-hidden
                            />
                            <span className="text-ink truncate">{slice.name}</span>
                          </span>
                        </th>
                        <td className="text-ink py-2 text-right">
                          <Money value={slice.total} />
                        </td>
                        <td className="text-ink-soft tnum py-2 text-right">
                          {percentOf(slice.total, spendTotal)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-line border-t">
                      <th scope="row" className="text-ink py-2 text-left font-semibold">
                        Total
                      </th>
                      <td className="text-ink py-2 text-right font-semibold">
                        <Money value={spendTotal} />
                      </td>
                      <td className="text-ink-soft tnum py-2 text-right">100%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ) : null}
        </CardBody>
      </Card>
    </div>
  )
}

function sliceColor(color: string | null, index: number): string {
  return color ?? FALLBACK_COLORS[index % FALLBACK_COLORS.length] ?? '#64748b'
}

function Figure({
  label,
  value,
  loading,
  tone,
}: {
  label: string
  value: number | undefined
  loading: boolean
  tone: string
}) {
  return (
    <Card className="p-4">
      <p className="text-ink-soft text-xs font-medium">{label}</p>
      {loading || value === undefined ? (
        <Skeleton className="mt-2 h-7 w-28" />
      ) : (
        <p className={`mt-1 text-lg font-semibold ${tone}`}>
          <Money value={value} />
        </p>
      )}
    </Card>
  )
}
