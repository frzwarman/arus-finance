import { Link } from '@tanstack/react-router'
import {
  ArrowRight,
  CalendarDays,
  ChartPie,
  Flame,
  PiggyBank,
  Scale,
  Tags,
  Target,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { Money, TYPE_META, TypedAmount } from '@/components/money'
import { Button } from '@/components/ui/button'
import { Card, CardBody, CardHeader, CardTitle } from '@/components/ui/card'
import { EmptyState, ListSkeleton, ProgressBar, Skeleton } from '@/components/ui/feedback'
import { IconTile, type PopTone } from '@/components/ui/tile'
import type { AccountWithBalance } from '@/features/accounts/api'
import { budgetState } from '@/features/budgets/state'
import { SpendRow } from '@/features/categories/SpendRow'
import { categoryVisual } from '@/features/categories/visual'
import { STREAK_WINDOW_DAYS } from '@/features/transactions/api'
import { TxIcon } from '@/features/transactions/TxIcon'
import { formatDayShort } from '@/lib/dates'
import { formatIDR, percentOf } from '@/lib/money'
import { cn } from '@/lib/utils'
import type { Category, Transaction } from '@/types/database'

type Spend = { categoryId: string; name: string; color: string | null; total: number }
type Budget = { budgetId: string; categoryId: string; categoryName: string; amount: number; spent: number }

/* ------------------------------------------------------------------------ */
/* Service grid: the super-app row of colourful shortcuts (phones only;     */
/* the desktop sidebar already lists these).                                */
/* ------------------------------------------------------------------------ */

const SERVICES: { to: string; label: string; icon: LucideIcon; tone: PopTone }[] = [
  { to: '/accounts', label: 'Accounts', icon: Wallet, tone: 'ocean' },
  { to: '/reports', label: 'Reports', icon: ChartPie, tone: 'grape' },
  { to: '/settings/categories', label: 'Categories', icon: Tags, tone: 'bubblegum' },
  { to: '/settings/workspaces', label: 'Workspaces', icon: Users, tone: 'sky' },
]

export function ServiceGrid() {
  return (
    <nav aria-label="Shortcuts" className="grid grid-cols-4 gap-2 lg:hidden">
      {SERVICES.map((s) => (
        <Link
          key={s.to}
          to={s.to}
          className="pressable flex flex-col items-center gap-1.5 rounded-tile py-1 text-center"
        >
          <IconTile icon={s.icon} tone={s.tone} size="lg" />
          <span className="text-ink text-xs font-bold">{s.label}</span>
        </Link>
      ))}
    </nav>
  )
}

/* ------------------------------------------------------------------------ */
/* Insights: three swipeable cards that say what the numbers mean.          */
/* ------------------------------------------------------------------------ */

const INSIGHT_TONES: Record<PopTone, string> = {
  mint: 'bg-pop-mint-soft',
  sky: 'bg-pop-sky-soft',
  sun: 'bg-pop-sun-soft',
  coral: 'bg-pop-coral-soft',
  grape: 'bg-pop-grape-soft',
  bubblegum: 'bg-pop-bubblegum-soft',
  tangerine: 'bg-pop-tangerine-soft',
  ocean: 'bg-pop-ocean-soft',
  slate: 'bg-pop-slate-soft',
}

function InsightCard({
  to,
  tone,
  art,
  title,
  body,
}: {
  to: string
  tone: PopTone
  art: ReactNode
  title: string
  body: ReactNode
}) {
  return (
    <Link
      to={to}
      className={cn(
        'pressable flex w-[78%] shrink-0 items-start gap-3 rounded-card p-4 sm:w-[46%] lg:w-auto',
        INSIGHT_TONES[tone],
      )}
    >
      <div className="min-w-0 flex-1">
        <p className="text-ink text-[15px] leading-snug font-extrabold">{title}</p>
        <p className="text-ink-soft mt-1 text-sm">{body}</p>
      </div>
      {art}
    </Link>
  )
}

export function Insights({
  spending,
  budgets,
  income,
  expense,
  categories,
  loading,
  streak,
  closedMonth,
}: {
  spending: Spend[] | undefined
  budgets: Budget[] | undefined
  income: number | undefined
  expense: number | undefined
  categories: Map<string, Category>
  loading: boolean
  streak: { length: number; loggedToday: boolean } | undefined
  /** The month's name when looking back at a finished month, else null. */
  closedMonth: string | null
}) {
  if (loading) {
    return (
      <div className="rail -mx-4 flex scroll-px-4 gap-3 overflow-x-auto px-4 lg:mx-0 lg:grid lg:grid-cols-2 lg:px-0">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28 w-[78%] shrink-0 rounded-card sm:w-[46%] lg:w-auto lg:last:col-span-2" />
        ))}
      </div>
    )
  }

  const cards: ReactNode[] = []

  if (streak) {
    cards.push(
      <InsightCard
        key="streak"
        to="/transactions"
        tone="tangerine"
        title={
          streak.length > STREAK_WINDOW_DAYS
            ? `${STREAK_WINDOW_DAYS}+ day streak`
            : streak.length > 0
              ? `${streak.length}-day streak`
              : 'Start a streak'
        }
        body={
          streak.length === 0
            ? 'Log one transaction a day and watch the flame grow.'
            : streak.loggedToday
              ? 'Logged today. See you tomorrow.'
              : 'Log something today to keep it going.'
        }
        art={<IconTile icon={Flame} tone="tangerine" />}
      />,
    )
  }

  const totalSpend = (spending ?? []).reduce((sum, s) => sum + s.total, 0)
  const top = spending?.[0]
  if (top && totalSpend > 0) {
    const category = categories.get(top.categoryId)
    const visual = category ? categoryVisual(category) : null
    cards.push(
      <InsightCard
        key="top"
        to="/reports"
        tone={visual?.tone ?? 'sun'}
        title={`${top.name} is your top spend`}
        body={`${percentOf(top.total, totalSpend)}% of everything you spent this month.`}
        art={visual ? <IconTile icon={visual.icon} tone={visual.tone} color={visual.color} /> : null}
      />,
    )
  }

  if (budgets && budgets.length > 0) {
    const over = budgets.filter((b) => budgetState(b.spent, b.amount) === 'over')
    const fine = budgets.filter((b) => budgetState(b.spent, b.amount) === 'ok').length
    const first = over[0]
    cards.push(
      <InsightCard
        key="budgets"
        to="/budgets"
        tone={first ? 'coral' : 'mint'}
        title={
          first
            ? over.length === 1
              ? `${first.categoryName} is over budget`
              : `${over.length} budgets are over`
            : fine === budgets.length
              ? `All ${budgets.length} budgets on track`
              : `${fine} of ${budgets.length} budgets on track`
        }
        body={
          first ? (
            <>
              Over by <Money value={first.spent - first.amount} /> so far.
            </>
          ) : (
            'Keep it up. Tap to see how much room is left.'
          )
        }
        art={<IconTile icon={Target} tone={first ? 'coral' : 'mint'} />}
      />,
    )
  } else {
    cards.push(
      <InsightCard
        key="budgets"
        to="/budgets"
        tone="tangerine"
        title="Give your money a plan"
        body="Set a monthly budget per category and Arus tracks it for you."
        art={<IconTile icon={PiggyBank} tone="tangerine" />}
      />,
    )
  }

  const net = (income ?? 0) - (expense ?? 0)
  cards.push(
    <InsightCard
      key="net"
      to="/transactions"
      tone={net > 0 ? 'sky' : net === 0 ? 'slate' : 'sun'}
      title={
        income === 0 && expense === 0
          ? 'Nothing logged yet'
          : closedMonth && net > 0
            ? `${closedMonth} closed in the green`
            : net === 0
              ? 'You broke even'
              : net > 0
                ? `You're up ${formatIDR(net)}`
                : `You're down ${formatIDR(-net)}`
      }
      body={
        income === 0 && expense === 0
          ? closedMonth
            ? 'Nothing was recorded that month.'
            : 'Add your first transaction of the month.'
          : closedMonth && net > 0
            ? `You kept ${formatIDR(net)} more than you spent.`
            : net === 0
              ? 'What came in went out, to the rupiah.'
              : net > 0
                ? 'More came in than went out this month.'
                : 'More went out than came in this month.'
      }
      art={
        income === 0 && expense === 0 ? (
          <IconTile icon={CalendarDays} tone="slate" />
        ) : net === 0 ? (
          <IconTile icon={Scale} tone="slate" />
        ) : net > 0 ? (
          <IconTile icon={TrendingUp} tone="mint" />
        ) : (
          <IconTile icon={TrendingDown} tone="tangerine" />
        )
      }
    />,
  )

  return (
    <section aria-label="Insights" className="rail -mx-4 flex scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6 lg:mx-0 lg:grid lg:grid-cols-2 lg:overflow-visible lg:px-0 lg:[&>*:last-child:nth-child(odd)]:col-span-2">
      {cards}
    </section>
  )
}

/* ------------------------------------------------------------------------ */
/* Recent activity                                                          */
/* ------------------------------------------------------------------------ */

export function RecentActivity({
  rows,
  loading,
  categories,
  accountName,
}: {
  rows: Transaction[] | undefined
  loading: boolean
  categories: Map<string, Category>
  accountName: Map<string, string>
}) {
  return (
    <Card>
      <CardHeader className="items-center pb-2">
        <CardTitle>Recent activity</CardTitle>
        <Button variant="link" size="sm" className="px-0" asChild>
          <Link to="/transactions">
            See all <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </Button>
      </CardHeader>
      <CardBody>
        {loading ? <ListSkeleton rows={4} /> : null}
        {rows?.length === 0 ? (
          <EmptyState
            icon={TYPE_META.expense.icon}
            title="Nothing recorded this month"
            body="Tap the green plus to log income, an expense, or a transfer."
          />
        ) : null}
        <ul className="space-y-1">
          {rows?.slice(0, 5).map((tx) => {
            const category = tx.category_id ? categories.get(tx.category_id) : undefined
            const detail =
              tx.type === 'transfer'
                ? `${accountName.get(tx.account_id) ?? 'Account'} to ${accountName.get(tx.transfer_account_id ?? '') ?? 'account'}`
                : (category?.name ?? 'Uncategorised')
            return (
              <li key={tx.id} className="flex items-center gap-3 py-1.5">
                <TxIcon tx={tx} category={category} />
                <div className="min-w-0 flex-1">
                  <p className="text-ink truncate text-sm font-bold">{tx.payee || TYPE_META[tx.type].label}</p>
                  <p className="text-ink-soft truncate text-xs">
                    {formatDayShort(tx.occurred_on)}, {detail}
                  </p>
                </div>
                <TypedAmount type={tx.type} amount={tx.amount} className="text-sm font-extrabold" />
              </li>
            )
          })}
        </ul>
      </CardBody>
    </Card>
  )
}

/* ------------------------------------------------------------------------ */
/* Where it went: a ranked list, not a pie. Each row names its category, so */
/* colour is decoration and never the only way to tell two apart.          */
/* ------------------------------------------------------------------------ */

export function WhereItWent({
  spending,
  loading,
  categories,
}: {
  spending: Spend[] | undefined
  loading: boolean
  categories: Map<string, Category>
}) {
  const total = (spending ?? []).reduce((sum, s) => sum + s.total, 0)
  const top = (spending ?? []).slice(0, 5)
  const rest = (spending ?? []).slice(5).reduce((sum, s) => sum + s.total, 0)

  return (
    <Card>
      <CardHeader className="items-baseline pb-3">
        <CardTitle>Where it went</CardTitle>
        {total > 0 ? <Money value={total} className="text-ink-soft text-sm font-bold" /> : null}
      </CardHeader>
      <CardBody>
        {loading ? <ListSkeleton rows={3} /> : null}
        {spending?.length === 0 ? (
          <p className="text-ink-soft py-6 text-center text-sm">No spending yet this month.</p>
        ) : null}
        <ul className="space-y-3">
          {top.map((s) => (
            <SpendRow
              key={s.categoryId}
              name={s.name}
              total={s.total}
              share={percentOf(s.total, total)}
              category={categories.get(s.categoryId)}
            />
          ))}
          {rest > 0 ? (
            <li className="text-ink-soft flex justify-between pl-12 text-sm">
              <span>Everything else</span>
              <Money value={rest} className="font-semibold" />
            </li>
          ) : null}
        </ul>
      </CardBody>
    </Card>
  )
}

/* ------------------------------------------------------------------------ */
/* Budgets preview: the three closest to their limit.                       */
/* ------------------------------------------------------------------------ */

export function BudgetsPreview({
  budgets,
  loading,
  categories,
  canWrite,
}: {
  budgets: Budget[] | undefined
  loading: boolean
  categories: Map<string, Category>
  canWrite: boolean
}) {
  const closest = [...(budgets ?? [])]
    .sort((a, b) => b.spent / Math.max(b.amount, 1) - a.spent / Math.max(a.amount, 1))
    .slice(0, 3)

  return (
    <Card>
      <CardHeader className="items-center pb-3">
        <CardTitle>Budgets</CardTitle>
        <Button variant="link" size="sm" className="px-0" asChild>
          <Link to="/budgets">
            All <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </Button>
      </CardHeader>
      <CardBody>
        {loading ? <ListSkeleton rows={2} lead={false} /> : null}
        {budgets?.length === 0 ? (
          <EmptyState
            icon={Target}
            title="No budgets for this month"
            body="Set a monthly limit per category to see progress here."
            action={
              canWrite ? (
                <Button variant="soft" size="sm" asChild>
                  <Link to="/budgets">Set budgets</Link>
                </Button>
              ) : undefined
            }
          />
        ) : null}
        <ul className="space-y-4">
          {closest.map((b) => {
            const state = budgetState(b.spent, b.amount)
            const category = categories.get(b.categoryId)
            const visual = category ? categoryVisual(category) : null
            const pct = percentOf(b.spent, b.amount)
            return (
              <li key={b.budgetId}>
                <div className="flex items-center gap-3">
                  {visual ? (
                    <IconTile icon={visual.icon} tone={visual.tone} color={visual.color} size="sm" />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-ink truncate text-sm font-bold">{b.categoryName}</span>
                      <span
                        className={cn(
                          'shrink-0 text-xs font-bold',
                          state === 'over' ? 'text-expense' : state === 'close' ? 'text-warn' : 'text-ink-soft',
                        )}
                      >
                        {state === 'over' ? (
                          <>
                            Over by <Money value={b.spent - b.amount} />
                          </>
                        ) : (
                          <>
                            <Money value={b.amount - b.spent} /> left
                          </>
                        )}
                      </span>
                    </div>
                    <div className="mt-1.5">
                      <ProgressBar
                        value={pct}
                        tone={state === 'over' ? 'expense' : state === 'close' ? 'warn' : 'accent'}
                        label={`${b.categoryName}: ${pct}% of budget used`}
                      />
                    </div>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      </CardBody>
    </Card>
  )
}

/* ------------------------------------------------------------------------ */
/* Accounts (desktop column; phones reach them from the shortcut row).       */
/* ------------------------------------------------------------------------ */

export function AccountsCard({ accounts }: { accounts: AccountWithBalance[] | undefined }) {
  return (
    <Card className="hidden lg:block">
      <CardHeader className="items-center pb-3">
        <CardTitle>Accounts</CardTitle>
        <Button variant="link" size="sm" className="px-0" asChild>
          <Link to="/accounts">
            All <ArrowRight className="size-3.5" aria-hidden />
          </Link>
        </Button>
      </CardHeader>
      <CardBody>
        <ul className="space-y-2.5">
          {accounts?.slice(0, 6).map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-3">
              <span className="text-ink truncate text-sm font-semibold">{a.name}</span>
              <Money value={a.balance} className="text-ink text-sm font-bold" />
            </li>
          ))}
        </ul>
      </CardBody>
    </Card>
  )
}
