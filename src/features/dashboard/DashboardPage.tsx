import { Link } from '@tanstack/react-router'
import { animate, useReducedMotion } from 'motion/react'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronDown, Eye, EyeOff } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { useAddTransaction } from '@/app/add'
import { MonthSelector, WorkspaceMenu } from '@/app/AppShell'
import { useMonth } from '@/app/month'
import { WaveMark } from '@/components/wave-mark'
import { Avatar } from '@/components/ui/avatar'
import { Waves } from '@/components/waves'
import { ErrorState, Skeleton } from '@/components/ui/feedback'
import { IconTile } from '@/components/ui/tile'
import { useAccounts } from '@/features/accounts/api'
import { useSession, useWorkspace } from '@/features/auth/session'
import { useBudgets } from '@/features/budgets/api'
import { useCategories } from '@/features/categories/api'
import { useSpendingByCategory } from '@/features/reports/api'
import { useProfile } from '@/features/settings/api'
import {
  useLoggingDays,
  useTransactionTotals,
  useTransactions,
  type TxFilters,
} from '@/features/transactions/api'
import { loggingStreak } from '@/features/transactions/streak'
import { formatMonth, monthRange, startOfMonth, todayInJakarta } from '@/lib/dates'
import { messageFor } from '@/lib/errors'
import { formatIDR } from '@/lib/money'
import { cn } from '@/lib/utils'
import type { TransactionType } from '@/types/database'
import {
  AccountsCard,
  BudgetsPreview,
  Insights,
  RecentActivity,
  ServiceGrid,
  WhereItWent,
} from './HomeSections'
import { Onboarding } from './Onboarding'

const HIDE_KEY = 'arus.hideAmounts'

/** Big, but under the wave mark's 112 x 70; the stored picture is 128px, so it stays sharp. */
const AVATAR = 'size-16 text-xl font-extrabold ring-[3px] ring-white/85'

export function DashboardPage() {
  const { active, canWrite } = useWorkspace()
  const { userId, email } = useSession()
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
  const budgets = useBudgets(workspaceId, month)
  const categories = useCategories(workspaceId, { includeArchived: true })
  const profile = useProfile(userId ?? '')
  const days = useLoggingDays(workspaceId)
  const streak = days.data ? loggingStreak(days.data, todayInJakarta()) : undefined
  const pastMonth = month < startOfMonth(todayInJakarta())

  const netWorth = (accounts.data ?? []).reduce((sum, a) => sum + a.balance, 0)
  const accountName = new Map((accounts.data ?? []).map((a) => [a.id, a.name]))
  const categoryById = new Map((categories.data ?? []).map((c) => [c.id, c]))

  const income = totals.data?.income
  const expense = totals.data?.expense
  const firstName =
    profile.data?.display_name?.trim().split(/\s+/)[0] ?? email?.split('@')[0] ?? 'there'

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

  if (accounts.data?.length === 0) {
    return (
      <Onboarding
        workspaceId={workspaceId}
        workspaceName={active?.name ?? 'this workspace'}
        canWrite={canWrite}
      />
    )
  }

  return (
    <div className="space-y-6">
      <HomeBand
        firstName={firstName}
        workspaceName={active?.name ?? ''}
        avatar={<Avatar src={profile.data?.avatar_url} name={profile.data?.display_name} email={email} className={AVATAR} />}
      />

      <WalletCard
        balance={accounts.isPending ? undefined : netWorth}
        income={income}
        expense={expense}
      />

      <ServiceGrid />

      <Insights
        spending={spending.data}
        budgets={budgets.data}
        income={income}
        expense={expense}
        categories={categoryById}
        loading={spending.isPending || budgets.isPending || totals.isPending}
        streak={streak}
        closedMonth={pastMonth ? formatMonth(month) : null}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
        <RecentActivity
          rows={recent.data?.rows}
          loading={recent.isPending}
          categories={categoryById}
          accountName={accountName}
        />
        <div className="space-y-6">
          <WhereItWent spending={spending.data} loading={spending.isPending} categories={categoryById} />
          <BudgetsPreview
            budgets={budgets.data}
            loading={budgets.isPending}
            categories={categoryById}
            canWrite={canWrite}
          />
          <AccountsCard accounts={accounts.data} />
        </div>
      </div>
    </div>
  )
}

/**
 * The jade header. On phones it bleeds to the screen edges and the wallet card
 * rides up over its bottom edge, the way a super-app home opens. Your picture
 * sits over the wave mark, a little smaller than it, and opens Settings.
 */
function HomeBand({
  firstName,
  workspaceName,
  avatar,
}: {
  firstName: string
  workspaceName: string
  avatar: ReactNode
}) {
  return (
    <section className="band relative -mx-4 -mt-4 overflow-hidden rounded-b-[2rem] px-5 pt-6 pb-24 sm:-mx-6 sm:px-7 lg:mx-0 lg:mt-0 lg:rounded-card lg:pb-24">
      <Waves />
      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-white/85">Hi, {firstName}</p>
          <h1 className="mt-0.5 text-[1.75rem] leading-tight text-white">
            <WorkspaceMenu>
              <button type="button" className="pressable -ml-1 inline-flex items-center gap-1 rounded-full px-1 text-left">
                <span className="truncate">{workspaceName}</span>
                <ChevronDown className="size-5 shrink-0 opacity-80" strokeWidth={2.6} aria-hidden />
              </button>
            </WorkspaceMenu>
          </h1>
          <div className="mt-2 -ml-2 lg:hidden">
            <MonthSelector onBand />
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-center gap-1.5">
          <Link to="/settings" aria-label="Profile and settings" className="pressable rounded-full">
            {avatar}
          </Link>
          {/* The lines sit mid-box; the negative margin tucks its empty lower edge in. */}
          <WaveMark onBand className="-mb-4 w-28" />
        </div>
      </div>
    </section>
  )
}

function useHiddenAmounts() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(HIDE_KEY) === '1'
    } catch {
      return false
    }
  })
  const toggle = () =>
    setHidden((h) => {
      try {
        localStorage.setItem(HIDE_KEY, h ? '0' : '1')
      } catch {
        /* private mode */
      }
      return !h
    })
  return [hidden, toggle] as const
}

/** Hidden amounts: dots on screen, words for a screen reader. */
function Masked() {
  return (
    <>
      <span aria-hidden>Rp ••••••</span>
      <span className="sr-only">Hidden</span>
    </>
  )
}

function WalletCard({
  balance,
  income,
  expense,
}: {
  balance: number | undefined
  income: number | undefined
  expense: number | undefined
}) {
  const [hidden, toggleHidden] = useHiddenAmounts()
  const add = useAddTransaction()

  return (
    <section className="panel relative z-10 -mt-24 rounded-card border p-4 sm:p-5 lg:-mt-20 lg:mx-5">
      <div className="lg:flex lg:items-center lg:justify-between lg:gap-6">
        <div>
          <div className="flex items-center gap-1.5">
            <p className="text-ink-soft text-sm font-semibold">Total balance</p>
            <button
              type="button"
              onClick={toggleHidden}
              aria-label={hidden ? 'Show balance' : 'Hide balance'}
              className="pressable text-ink-faint hover:text-ink grid size-8 place-items-center rounded-full"
            >
              {hidden ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
          <div className="text-ink tnum text-[2rem] leading-tight font-extrabold tracking-tight">
            {balance === undefined ? (
              <Skeleton className="mt-1 h-9 w-48" />
            ) : hidden ? (
              <Masked />
            ) : (
              <CountUp value={balance} />
            )}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 lg:flex">
            <Flow label="In this month" value={income} hidden={hidden} type="income" />
            <Flow label="Out this month" value={expense} hidden={hidden} type="expense" />
          </div>
        </div>

        {add ? (
          <div className="border-line mt-4 grid grid-cols-3 gap-2 border-t pt-4 lg:mt-0 lg:min-w-80 lg:border-t-0 lg:pt-0">
            <QuickAction label="Expense" onClick={() => add('expense')} type="expense" />
            <QuickAction label="Income" onClick={() => add('income')} type="income" />
            <QuickAction label="Transfer" onClick={() => add('transfer')} type="transfer" />
          </div>
        ) : null}
      </div>
    </section>
  )
}

const FLOW_META = {
  income: { icon: ArrowDownLeft, tile: 'bg-income-soft text-income', sign: '+' },
  expense: { icon: ArrowUpRight, tile: 'bg-expense-soft text-expense', sign: '−' },
  transfer: { icon: ArrowLeftRight, tile: 'bg-transfer-soft text-transfer', sign: '' },
} as const

function Flow({
  label,
  value,
  hidden,
  type,
}: {
  label: string
  value: number | undefined
  hidden: boolean
  type: 'income' | 'expense'
}) {
  const meta = FLOW_META[type]
  return (
    <div className="bg-surface-sunken flex min-w-0 items-center gap-2 rounded-tile p-2 pr-2.5">
      <span className={cn('grid size-7 shrink-0 place-items-center rounded-lg', meta.tile)} aria-hidden>
        <meta.icon className="size-4" strokeWidth={2.6} />
      </span>
      <div className="min-w-0">
        <p className="text-ink-soft text-xs font-semibold">{label}</p>
        {/* Never truncated: a cut-off amount is a wrong amount. */}
        <p className="text-ink tnum text-[0.8125rem] leading-tight font-extrabold">
          {value === undefined ? '…' : hidden ? <Masked /> : `${meta.sign}${formatIDR(value)}`}
        </p>
      </div>
    </div>
  )
}

const ACTION_TONE = { expense: 'coral', income: 'mint', transfer: 'sky' } as const

function QuickAction({
  label,
  type,
  onClick,
}: {
  label: string
  type: TransactionType
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Add ${label.toLowerCase()}`}
      className="pressable flex flex-col items-center gap-1.5 rounded-tile py-1"
    >
      <IconTile icon={FLOW_META[type].icon} tone={ACTION_TONE[type]} />
      <span className="text-ink text-xs font-bold">{label}</span>
    </button>
  )
}

/**
 * The balance counts up the first time it is shown in a session, then never
 * again: on every return to Home it would just be a delay. Writes the text
 * straight into the node so React does not re-render sixty times a second.
 */
let counted = false

function CountUp({ value }: { value: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const reduce = useReducedMotion()

  useEffect(() => {
    const node = ref.current
    if (!node) return
    if (counted || reduce) {
      node.textContent = formatIDR(value)
      return
    }
    const controls = animate(Math.round(value * 0.6), value, {
      duration: 0.9,
      ease: [0.23, 1, 0.32, 1],
      onUpdate: (v) => (node.textContent = formatIDR(Math.round(v))),
      onComplete: () => (counted = true),
    })
    return () => {
      controls.stop()
      node.textContent = formatIDR(value)
    }
  }, [value, reduce])

  return <span ref={ref}>{formatIDR(value)}</span>
}
