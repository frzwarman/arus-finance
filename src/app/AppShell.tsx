import { Link, useRouterState } from '@tanstack/react-router'
import {
  ChartPie,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  House,
  LogOut,
  Monitor,
  Moon,
  Plus,
  ReceiptText,
  Settings,
  Sun,
  Target,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import * as Popover from '@radix-ui/react-popover'
import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { Celebration, type CelebrationMessage } from '@/components/celebration'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { EmptyState } from '@/components/ui/feedback'
import {
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from '@/components/ui/menu'
import { IconTile, type PopTone } from '@/components/ui/tile'
import { useAccounts } from '@/features/accounts/api'
import { useSession, useWorkspace } from '@/features/auth/session'
import type { BudgetRow } from '@/features/budgets/api'
import { useCategories } from '@/features/categories/api'
import { useProfile } from '@/features/settings/api'
import { useLoggingDays, type TransactionInput, type TxFilters } from '@/features/transactions/api'
import { celebrationFor } from '@/features/transactions/streak'
import { TransactionForm } from '@/features/transactions/TransactionForm'
import { formatMonth, isoMonth, monthRange, startOfMonth, todayInJakarta } from '@/lib/dates'
import { isDemo } from '@/lib/demo'
import { cn } from '@/lib/utils'
import type { TransactionType } from '@/types/database'
import { AddContext } from './add'
import { useMonth } from './month'
import { qk } from './query'
import { useTheme, type Theme } from './theme'

const NAV: { to: string; label: string; icon: LucideIcon; tone: PopTone }[] = [
  { to: '/', label: 'Home', icon: House, tone: 'mint' },
  { to: '/transactions', label: 'Transactions', icon: ReceiptText, tone: 'sky' },
  { to: '/accounts', label: 'Accounts', icon: Wallet, tone: 'ocean' },
  { to: '/budgets', label: 'Budgets', icon: Target, tone: 'tangerine' },
  { to: '/reports', label: 'Reports', icon: ChartPie, tone: 'grape' },
  { to: '/settings', label: 'Settings', icon: Settings, tone: 'slate' },
]

/** On phones, these pages get a month bar; Home carries its own in the band. */
const MONTH_ROUTES = ['/transactions', '/budgets', '/reports']

const SPRING = { type: 'spring', duration: 0.4, bounce: 0.25 } as const

// Home is the only exact match; the rest highlight on their prefix.
function isActive(pathname: string, to: string) {
  return to === '/' ? pathname === '/' : pathname.startsWith(to)
}

/**
 * An expense that leaves its month in the red, or its budget over, is no
 * moment for confetti. Read from what Home has already fetched, so nothing is
 * asked for it: elsewhere the answer can be missing, and then it is no.
 */
function overspends(client: QueryClient, workspaceId: string, entry: TransactionInput): boolean {
  if (entry.type !== 'expense') return false
  const { from, to } = monthRange(startOfMonth(entry.occurred_on))
  const whole: TxFilters = { from, to, type: null, accountId: null, categoryId: null, search: '', sort: 'date_desc' }
  const month = client.getQueryData<{ net: number }>(qk.totals(workspaceId, whole))
  const budget = client
    .getQueryData<BudgetRow[]>(qk.budgets(workspaceId, from))
    ?.find((b) => b.categoryId === entry.category_id)
  return (month && month.net < entry.amount) || (budget && budget.spent + entry.amount > budget.amount) || false
}

export function AppShell({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const [add, setAdd] = useState<{ open: boolean; type?: TransactionType }>({ open: false })
  const [celebration, setCelebration] = useState<CelebrationMessage | null>(null)
  const { pathname } = useRouterState({ select: (s) => s.location })
  const { canWrite, active } = useWorkspace()
  const reduceMotion = useReducedMotion()
  const openAdd = useCallback((type?: TransactionType) => setAdd({ open: true, type }), [])
  const days = useLoggingDays(active?.id ?? '')
  const endCelebration = useCallback(() => setCelebration(null), [])

  // Reports is a file of its own. Fetched while nobody waits for it, it also opens without a connection.
  useEffect(() => {
    const soon = setTimeout(() => void import('@/features/reports/ReportsPage').catch(() => undefined), 3000)
    return () => clearTimeout(soon)
  }, [])

  // Entries saved since the last fetch of logging days. Until the refetch
  // that each save triggers lands, they are added by hand, so two quick
  // saves cannot both claim the same milestone. Unknown history never
  // celebrates.
  const unsynced = useRef<string[]>([])
  useEffect(() => {
    unsynced.current = []
  }, [days.dataUpdatedAt])
  const onAdded = (entry: TransactionInput) => {
    const added = 'Transaction added'
    const message = days.data
      ? celebrationFor([...days.data, ...unsynced.current], entry.occurred_on, todayInJakarta())
      : null
    unsynced.current.push(entry.occurred_on)
    if (!message || overspends(client, active?.id ?? '', entry)) toast.success(added)
    else setCelebration({ title: message.title, body: `${added}. ${message.body}` })
  }

  return (
    <AddContext value={canWrite ? openAdd : null}>
      <div className="min-h-[calc(100dvh-var(--bar))] lg:flex">
        <a
          href="#main"
          className="bg-accent-strong text-on-accent sr-only z-50 rounded-full px-4 py-2 text-sm font-bold focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>
        <Sidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <DesktopHeader onAdd={() => openAdd()} />
          {MONTH_ROUTES.some((r) => pathname.startsWith(r)) ? <MobileMonthBar /> : null}
          {/* Route changes happen tens of times a day: a quick fade, no travel. */}
          <motion.main
            id="main"
            key={pathname}
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-32 sm:px-6 lg:pt-6 lg:pb-12"
          >
            {children}
          </motion.main>
          <TabBar addOpen={add.open} onAdd={() => openAdd()} />
        </div>
        <AddTransactionDialog
          open={add.open}
          type={add.type}
          onOpenChange={(open) => setAdd((s) => ({ ...s, open }))}
          onAdded={onAdded}
        />
        <Celebration message={celebration} onDone={endCelebration} />
      </div>
    </AddContext>
  )
}

export function Brand() {
  return (
    <Link to="/" className="pressable flex items-center gap-2.5 rounded-xl px-1 py-1">
      <span className="brand-tile grid size-9 shrink-0 place-items-center rounded-xl">
        <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
          <path d="M6 20c4-6 6 2 10-4s6 2 10-4" stroke="white" strokeWidth="3" strokeLinecap="round" fill="none" />
        </svg>
      </span>
      <span className="text-ink text-lg font-extrabold tracking-tight" translate="no">
        Arus
      </span>
    </Link>
  )
}

function Sidebar() {
  const { pathname } = useRouterState({ select: (s) => s.location })
  const { active } = useWorkspace()
  return (
    <aside className="bg-surface-raised border-line sticky top-(--bar) hidden h-[calc(100dvh-var(--bar))] w-64 shrink-0 flex-col border-r lg:flex">
      <div className="px-4 pt-5 pb-4">
        <Brand />
      </div>
      <div className="px-3 pb-4">
        <WorkspaceMenu>
          <Button variant="secondary" className="w-full justify-between gap-2">
            <span className="truncate">{active?.name}</span>
            <ChevronDown className="text-ink-faint shrink-0" aria-hidden />
          </Button>
        </WorkspaceMenu>
      </div>
      <nav className="flex-1 space-y-1 px-3" aria-label="Main">
        {NAV.map((item) => {
          const current = isActive(pathname, item.to)
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={current ? 'page' : undefined}
              className={cn(
                'relative flex items-center gap-3 rounded-full py-1.5 pr-4 pl-1.5 text-sm font-bold transition-colors',
                current ? 'text-accent-ink' : 'text-ink-soft hover:text-ink',
              )}
            >
              {current ? (
                <motion.span
                  layoutId="sidebar-pill"
                  className="bg-accent-soft absolute inset-0 rounded-full"
                  transition={SPRING}
                  aria-hidden
                />
              ) : null}
              <IconTile icon={item.icon} tone={item.tone} size="sm" className="relative rounded-full" />
              <span className="relative">{item.label}</span>
            </Link>
          )
        })}
      </nav>
      <div className="border-line border-t p-3">
        <AccountMenu />
      </div>
    </aside>
  )
}

function DesktopHeader({ onAdd }: { onAdd: () => void }) {
  const { canWrite } = useWorkspace()
  return (
    <header className="bg-surface/85 border-line sticky top-(--bar) z-30 hidden border-b backdrop-blur-md lg:block">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-2 px-6">
        <MonthSelector />
        <div className="flex-1" />
        {canWrite ? (
          <Button variant="primary" onClick={onAdd}>
            <Plus aria-hidden />
            Add transaction
          </Button>
        ) : null}
      </div>
    </header>
  )
}

function MobileMonthBar() {
  return (
    <div className="bg-surface/85 border-line sticky top-(--bar) z-20 flex justify-center border-b px-4 py-1.5 backdrop-blur-md lg:hidden">
      <MonthSelector />
    </div>
  )
}

/**
 * Arrows step one month; the label opens a year-by-month grid for jumping
 * further. A native <input type="month"> would be the obvious choice, but
 * desktop Safari renders it as a plain text box. `onBand` is the white
 * version that sits on Home's jade header.
 */
export function MonthSelector({ onBand }: { onBand?: boolean }) {
  const { month, step, isCurrent, setMonth } = useMonth()
  const arrow = cn(onBand && 'text-white hover:bg-white/15 hover:text-white')
  return (
    <div className="flex items-center gap-0.5">
      <Button variant="ghost" size="iconSm" className={arrow} aria-label="Previous month" onClick={() => step(-1)}>
        <ChevronLeft aria-hidden />
      </Button>
      <MonthPicker month={month} onPick={setMonth} onBand={onBand} />
      <Button variant="ghost" size="iconSm" className={arrow} aria-label="Next month" onClick={() => step(1)}>
        <ChevronRight aria-hidden />
      </Button>
      {!isCurrent ? (
        <Button
          variant="link"
          size="sm"
          className={cn('px-2', onBand && 'text-white hover:text-white')}
          onClick={() => setMonth(startOfMonth(todayInJakarta()))}
        >
          Today
        </Button>
      ) : null}
    </div>
  )
}

export function MonthPicker({
  month,
  onPick,
  onBand,
}: {
  month: string
  onPick: (month: string) => void
  onBand?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [year, setYear] = useState(() => Number(month.slice(0, 4)))
  const thisMonth = startOfMonth(todayInJakarta())

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        // Reopen on the selected month's year, not wherever the last browse ended.
        if (next) setYear(Number(month.slice(0, 4)))
        setOpen(next)
      }}
    >
      <Popover.Trigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn('min-w-32 px-2.5', onBand ? 'text-white hover:bg-white/15 hover:text-white' : 'text-ink')}
          aria-label="Choose month"
        >
          <span aria-live="polite">{formatMonth(month)}</span>
          <ChevronDown className={cn('size-3.5 opacity-70', onBand && 'max-[24rem]:hidden')} aria-hidden />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          className="panel-float dialog-pop z-50 w-64 origin-(--radix-popover-content-transform-origin) rounded-tile border p-2"
        >
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="iconSm" aria-label="Previous year" onClick={() => setYear(year - 1)}>
              <ChevronLeft aria-hidden />
            </Button>
            <span className="text-ink text-sm font-extrabold">{year}</span>
            <Button variant="ghost" size="iconSm" aria-label="Next year" onClick={() => setYear(year + 1)}>
              <ChevronRight aria-hidden />
            </Button>
          </div>
          <div className="mt-1 grid grid-cols-3 gap-1" role="listbox" aria-label={`Months of ${year}`}>
            {Array.from({ length: 12 }, (_, i) => {
              const value = isoMonth(year, i + 1)
              const selected = value === month
              return (
                <button
                  key={value}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onPick(value)
                    setOpen(false)
                  }}
                  className={cn(
                    'pressable rounded-full py-2 text-sm font-semibold transition-colors',
                    selected ? 'bg-accent-strong text-on-accent' : 'text-ink hover:bg-surface-sunken',
                    value === thisMonth && !selected && 'text-accent-ink',
                  )}
                >
                  {formatMonth(value).slice(0, 3)}
                </button>
              )
            })}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  )
}

/** The workspace list behind any trigger: the sidebar button, Home's title. */
export function WorkspaceMenu({ children }: { children: ReactNode }) {
  const { workspaces, active, setActive } = useWorkspace()
  if (!active) return null

  return (
    <Menu>
      <MenuTrigger asChild>{children}</MenuTrigger>
      <MenuContent align="start">
        <MenuLabel>Workspaces</MenuLabel>
        {workspaces.map((w) => (
          <MenuItem key={w.id} onSelect={() => setActive(w.id)}>
            <span className="flex-1 truncate">{w.name}</span>
            <span className="text-ink-faint text-xs capitalize">{w.role}</span>
            {w.id === active.id ? <Check className="text-accent" aria-hidden /> : null}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem asChild>
          <Link to="/settings/workspaces">
            <Users aria-hidden />
            Manage workspaces
          </Link>
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

const THEME_OPTIONS: { value: Theme; label: string; icon: LucideIcon }[] = [
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
  { value: 'system', label: 'System', icon: Monitor },
]

function AccountMenu() {
  const { userId, email, signOut } = useSession()
  const { theme, setTheme } = useTheme()
  const profile = useProfile(userId ?? '')
  const name = profile.data?.display_name ?? null

  return (
    <Menu>
      <MenuTrigger asChild>
        <Button variant="ghost" className="w-full justify-start gap-2.5 px-2" aria-label="Account menu">
          <Avatar src={profile.data?.avatar_url} name={name} email={email} className="size-8 text-xs" />
          <span className="text-ink truncate text-sm">{name ?? email}</span>
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuLabel>
          <span className="text-ink block truncate">{name ?? email}</span>
          {name ? <span className="text-ink-faint block truncate font-normal">{email}</span> : null}
        </MenuLabel>
        <MenuSeparator />
        <MenuLabel>Theme</MenuLabel>
        <MenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
          {THEME_OPTIONS.map((option) => (
            <MenuRadioItem key={option.value} value={option.value}>
              <option.icon className="text-ink-faint size-4" aria-hidden />
              {option.label}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuItem asChild>
          <Link to="/settings">
            <Settings aria-hidden />
            Settings
          </Link>
        </MenuItem>
        <MenuItem onSelect={() => void signOut()}>
          <LogOut aria-hidden />
          {isDemo ? 'Leave the sample' : 'Sign out'}
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

/**
 * The phone's tab bar: four destinations around a raised Add button, which is
 * the thing people do most. The Add icon turns into a close mark while the
 * sheet is open.
 */
function TabBar({ addOpen, onAdd }: { addOpen: boolean; onAdd: () => void }) {
  const { canWrite } = useWorkspace()
  const { userId, email } = useSession()
  const profile = useProfile(userId ?? '')

  return (
    <nav
      aria-label="Main"
      className="panel-float fixed inset-x-0 bottom-0 z-30 rounded-t-[1.75rem] border-t px-2 pt-1 pb-safe low:rounded-none low:pt-0.5 low:pb-[max(0.125rem,env(safe-area-inset-bottom))]! lg:hidden"
    >
      <div className={cn('mx-auto grid max-w-md items-end low:max-w-2xl', canWrite ? 'grid-cols-5' : 'grid-cols-4')}>
        <Tab to="/" label="Home" icon={<House className={TAB_ICON} />} />
        <Tab to="/transactions" label="Transactions" icon={<ReceiptText className={TAB_ICON} />} />
        {canWrite ? (
          <div className="flex flex-col items-center">
            <motion.button
              type="button"
              onClick={onAdd}
              aria-label="Add"
              whileTap={{ scale: 0.88 }}
              transition={{ type: 'spring', duration: 0.35, bounce: 0.45 }}
              className="bg-accent-strong text-on-accent shadow-pop ring-surface-raised -mt-6 grid size-[3.75rem] place-items-center rounded-full ring-[5px] low:mt-0 low:size-11 low:ring-0"
            >
              <motion.span
                className="grid place-items-center"
                animate={{ rotate: addOpen ? 45 : 0 }}
                transition={{ type: 'spring', duration: 0.35, bounce: 0.3 }}
              >
                <Plus className="size-7" strokeWidth={2.6} aria-hidden />
              </motion.span>
            </motion.button>
            <span className="text-ink-soft mt-0.5 text-xs font-bold tracking-tight low:hidden" aria-hidden>
              Add
            </span>
          </div>
        ) : null}
        <Tab to="/budgets" label="Budgets" icon={<Target className={TAB_ICON} />} />
        <Tab
          to="/settings"
          label="Me"
          icon={
            <Avatar
              src={profile.data?.avatar_url}
              name={profile.data?.display_name ?? null}
              email={email}
              className="relative size-7"
            />
          }
        />
      </div>
    </nav>
  )
}

const TAB_ICON = 'relative size-[1.375rem]'

function Tab({ to, label, icon }: { to: string; label: string; icon: ReactNode }) {
  const { pathname } = useRouterState({ select: (s) => s.location })
  const current = isActive(pathname, to)
  return (
    <Link
      to={to}
      aria-current={current ? 'page' : undefined}
      className={cn(
        'pressable flex min-h-14 flex-col items-center justify-center gap-0.5 pt-1 text-xs font-bold tracking-tight low:min-h-11 low:flex-row low:gap-1 low:pt-0',
        current ? 'text-accent-ink' : 'text-ink-soft',
      )}
    >
      {/* Hidden from assistive tech: the label names the tab (the avatar's
          initials would otherwise be read as part of it). */}
      <span className="relative grid h-8 w-14 place-items-center low:w-10" aria-hidden>
        {current ? (
          <motion.span layoutId="tab-pill" className="bg-accent-soft absolute inset-0 rounded-full" transition={SPRING} />
        ) : null}
        {icon}
      </span>
      {label}
    </Link>
  )
}

function AddTransactionDialog({
  open,
  type,
  onOpenChange,
  onAdded,
}: {
  open: boolean
  type?: TransactionType
  onOpenChange: (open: boolean) => void
  onAdded: (entry: TransactionInput) => void
}) {
  const { active } = useWorkspace()
  const { userId } = useSession()
  const { month } = useMonth()
  const isCurrentMonth = month === startOfMonth(todayInJakarta())
  const accounts = useAccounts(active?.id ?? '')
  const categories = useCategories(active?.id ?? '')

  if (!active || !userId) return null

  const usable = accounts.data ?? []

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {open ? (
        <DialogContent title="Add transaction" description={`In ${active.name}`}>
          {usable.length === 0 ? (
            <EmptyState
              icon={Wallet}
              title="No accounts yet"
              body="Create an account first; every transaction has to live in one."
              action={
                <Button variant="primary" asChild onClick={() => onOpenChange(false)}>
                  <Link to="/accounts">Go to accounts</Link>
                </Button>
              }
            />
          ) : (
            <TransactionForm
              key={type ?? 'expense'}
              workspaceId={active.id}
              userId={userId}
              accounts={usable}
              categories={categories.data ?? []}
              defaultDate={isCurrentMonth ? undefined : month}
              defaultType={type}
              onDone={(created) => {
                onOpenChange(false)
                if (created) onAdded(created)
              }}
            />
          )}
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
