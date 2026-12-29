import { Download, FileSpreadsheet, FileText } from 'lucide-react'
import { useReducedMotion } from 'motion/react'
import { Fragment, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import { toast } from 'sonner'
import { useMonth } from '@/app/month'
import { Money } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ErrorState, ListSkeleton, Skeleton } from '@/components/ui/feedback'
import { Field, Input } from '@/components/ui/field'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { ChipGroup, PageHeader, StatTiles } from '@/components/ui/page'
import { useAccounts } from '@/features/accounts/api'
import { useWorkspace } from '@/features/auth/session'
import { useCategories } from '@/features/categories/api'
import { SpendRow } from '@/features/categories/SpendRow'
import {
  fetchAllTransactions,
  useTransactionTotals,
  type TxFilters,
} from '@/features/transactions/api'
import { exportTransactions, type ExportFormat } from '@/features/transactions/export'
import { addMonths, formatDate, formatMonth, isIsoDate, monthRange } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import { formatCompact, formatIDR, percentOf } from '@/lib/money'
import { cn } from '@/lib/utils'
import { useMonthlySeries, useSpendingByCategory } from './api'

type Preset = 'month' | 'quarter' | 'year' | 'custom'

/**
 * Relative to the month in the month bar, not to today: "This month" would be
 * wrong while looking back at March. The line under the chips spells out the
 * exact dates either way.
 */
const PRESETS: { value: Preset; label: string }[] = [
  { value: 'month', label: 'Month' },
  { value: 'quarter', label: '3 months' },
  { value: 'year', label: 'Year' },
  { value: 'custom', label: 'Custom' },
]

/** Every preset ends with the header month, so stepping the month moves the range too. */
function presetRange(preset: Exclude<Preset, 'custom'>, month: string) {
  const { from, to } = monthRange(month)
  if (preset === 'quarter') return { from: addMonths(from, -2), to }
  if (preset === 'year') return { from: `${from.slice(0, 4)}-01-01`, to }
  return { from, to }
}

const TICK = { fill: 'var(--color-ink-soft)', fontSize: 12 }
const CHART = 'relative h-60 sm:h-64 lg:h-auto lg:min-h-64 lg:flex-1'
/** Heights for the loading bars, so the chart's placeholder looks like a chart. */
const SKELETON_BARS = [55, 70, 45, 80, 60, 75, 50, 85, 65, 70, 40, 60]

export function ReportsPage() {
  const { active } = useWorkspace()
  const { month } = useMonth()
  const reduceMotion = useReducedMotion()
  const workspaceId = active?.id ?? ''

  const [preset, setPreset] = useState<Preset>('month')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [exporting, setExporting] = useState(false)

  const valid = isIsoDate(from) && isIsoDate(to) && from <= to
  // Presets are derived on every render, so they follow the header month. A
  // custom range that does not parse falls back to the header month.
  const range =
    preset !== 'custom' ? presetRange(preset, month) : valid ? { from, to } : presetRange('month', month)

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

  const categoryById = new Map((categories.data ?? []).map((c) => [c.id, c]))
  const spendTotal = (spending.data ?? []).reduce((sum, s) => sum + s.total, 0)
  const count = totals.data?.count

  const choose = (next: Preset) => {
    // Custom opens on the range already on screen, not on empty inputs.
    if (next === 'custom' && preset !== 'custom') {
      setFrom(range.from)
      setTo(range.to)
    }
    setPreset(next)
  }

  async function onExport(format: ExportFormat) {
    setExporting(true)
    try {
      const rows = await fetchAllTransactions(workspaceId, filters)
      exportTransactions(rows, accounts.data ?? [], categories.data ?? [], active?.name ?? 'arus', format)
      toast.success(`Exported ${rows.length} transaction${rows.length === 1 ? '' : 's'}`)
    } catch (error) {
      toast.error(messageFor(error))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        subtitle="Every transaction in the range, dated in Jakarta time."
        actions={
          <Menu>
            <MenuTrigger asChild>
              <Button variant="secondary" loading={exporting}>
                <Download className="size-4" aria-hidden /> Export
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

      <Card>
        <CardBody className="space-y-4 pt-4 sm:pt-5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
            <ChipGroup label="Range" value={preset} options={PRESETS} onChange={choose} />
            <p className="text-ink-soft text-sm">
              <span className="text-ink font-semibold">
                {formatDate(range.from)} to {formatDate(range.to)}
              </span>{' '}
              {count === undefined ? null : (
                <span className="whitespace-nowrap">
                  · {count} transaction{count === 1 ? '' : 's'}
                </span>
              )}
            </p>
          </div>
          {preset === 'custom' ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:max-w-xl">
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
            </div>
          ) : null}
        </CardBody>
      </Card>

      {totals.error ? (
        <ErrorState message={messageFor(totals.error)} onRetry={() => void totals.refetch()} />
      ) : (
        <StatTiles income={totals.data?.income} expense={totals.data?.expense} loading={totals.isPending} />
      )}

      {/* Side by side, the chart is as tall as the list of categories beside it. */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <Card className="flex flex-col">
          <CardHeader className="flex-wrap">
            <div>
              <CardTitle>Monthly trend</CardTitle>
              <CardDescription>The 12 months ending {formatMonth(range.to)}.</CardDescription>
            </div>
            {series.error ? null : (
              <div className="text-ink-soft flex gap-4 pt-0.5 text-xs font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-chart-income size-2.5 rounded-sm" aria-hidden />
                  Income
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="bg-chart-expense size-2.5 rounded-sm" aria-hidden />
                  Expenses
                </span>
              </div>
            )}
          </CardHeader>
          <CardBody className="flex flex-1 flex-col">
            {series.isPending ? (
              <div className={cn(CHART, 'flex items-end gap-1.5 pb-7')}>
                {SKELETON_BARS.map((height, i) => (
                  <Skeleton key={i} className="flex-1" style={{ height: `${height}%` }} />
                ))}
              </div>
            ) : series.error ? (
              <ErrorState message={messageFor(series.error)} onRetry={() => void series.refetch()} />
            ) : (
              <>
                <div className={CHART}>
                  {/* Out of the flow, or its last height would hold the card open. */}
                  <ResponsiveContainer width="100%" height="100%" className="absolute inset-0">
                    <BarChart
                      aria-label="Monthly trend"
                      data={series.data}
                      barGap={2}
                      barCategoryGap="14%"
                      margin={{ top: 4, right: 0, bottom: 0, left: 0 }}
                    >
                      <CartesianGrid vertical={false} stroke="var(--color-line)" />
                      <XAxis
                        dataKey="month"
                        tickFormatter={(v: string) => formatMonth(v).slice(0, 3)}
                        tick={TICK}
                        tickLine={false}
                        axisLine={false}
                        tickMargin={8}
                        // Phones fit every other month: keep them evenly spaced, ending on the latest.
                        interval="equidistantPreserveEnd"
                      />
                      <YAxis
                        tickFormatter={formatCompact}
                        tick={TICK}
                        tickLine={false}
                        axisLine={false}
                        width="auto"
                      />
                      <Tooltip
                        content={TrendTooltip}
                        cursor={{ fill: 'var(--color-surface-sunken)' }}
                        isAnimationActive={!reduceMotion}
                      />
                      <Bar
                        dataKey="income"
                        name="Income"
                        fill="var(--color-chart-income)"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={18}
                        isAnimationActive={!reduceMotion}
                      />
                      <Bar
                        dataKey="expense"
                        name="Expenses"
                        fill="var(--color-chart-expense)"
                        radius={[6, 6, 0, 0]}
                        maxBarSize={18}
                        isAnimationActive={!reduceMotion}
                      />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                {/* The chart's numbers, for screen readers. In a box: a table ignores the
                    1px width of sr-only and would push the phone's page sideways. */}
                <div className="sr-only">
                  <table>
                    <caption>Income and expenses per month</caption>
                    <thead>
                      <tr>
                        <th scope="col">Month</th>
                        <th scope="col">Income</th>
                        <th scope="col">Expenses</th>
                      </tr>
                    </thead>
                    <tbody>
                      {series.data.map((row) => (
                        <tr key={row.month}>
                          <th scope="row">{formatMonth(row.month)}</th>
                          <td>{formatIDR(row.income)}</td>
                          <td>{formatIDR(row.expense)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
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
            {spending.isPending ? <ListSkeleton rows={4} /> : null}
            {spending.error ? (
              <ErrorState message={messageFor(spending.error)} onRetry={() => void spending.refetch()} />
            ) : null}
            {spending.data?.length === 0 ? (
              <p className="text-ink-soft py-8 text-center text-sm">No expenses in this range.</p>
            ) : null}
            {spending.data && spending.data.length > 0 ? (
              <>
                {/* The RPC returns categories largest first. */}
                <ol className="space-y-3.5">
                  {spending.data.map((s) => (
                    <SpendRow
                      key={s.categoryId}
                      name={s.name}
                      total={s.total}
                      share={percentOf(s.total, spendTotal)}
                      category={categoryById.get(s.categoryId)}
                    />
                  ))}
                </ol>
                <div className="border-line mt-4 flex items-baseline justify-between gap-2 border-t pt-3 pl-12">
                  <span className="text-ink text-sm font-bold">Total</span>
                  <Money value={spendTotal} className="text-ink text-sm font-extrabold" />
                </div>
              </>
            ) : null}
          </CardBody>
        </Card>
      </div>
    </div>
  )
}

/** Values lead, names follow; a short stroke of the bar colour keys each row. */
function TrendTooltip({ active, payload, label }: TooltipContentProps) {
  if (!active || payload.length === 0) return null
  return (
    <div className="panel-float rounded-control border px-3 py-2.5">
      <p className="text-ink-soft text-xs font-semibold">{formatMonth(String(label))}</p>
      <div className="mt-1.5 grid grid-cols-[auto_auto_auto] items-center gap-x-2 gap-y-1 text-sm">
        {payload.map((entry) => (
          <Fragment key={String(entry.dataKey)}>
            <span className="h-0.75 w-3 rounded-full" style={{ background: entry.color }} aria-hidden />
            <Money value={Number(entry.value)} className="text-ink text-right font-bold" />
            <span className="text-ink-soft">{entry.name}</span>
          </Fragment>
        ))}
      </div>
    </div>
  )
}
