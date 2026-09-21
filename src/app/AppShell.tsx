import { Link, useRouterState } from '@tanstack/react-router'
import {
  ChartPie,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Monitor,
  Moon,
  Plus,
  Settings,
  Sun,
  Target,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import * as Popover from '@radix-ui/react-popover'
import { motion, useReducedMotion } from 'motion/react'
import { useState, type ReactNode } from 'react'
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
import { useAccounts } from '@/features/accounts/api'
import { useSession, useWorkspace } from '@/features/auth/session'
import { useCategories } from '@/features/categories/api'
import { useProfile } from '@/features/settings/api'
import { TransactionForm } from '@/features/transactions/TransactionForm'
import { formatMonth, isoMonth, startOfMonth, todayInJakarta } from '@/lib/dates'
import { cn } from '@/lib/utils'
import { useMonth } from './month'
import { useTheme, type Theme } from './theme'

const NAV: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/transactions', label: 'Transactions', icon: ListOrdered },
  { to: '/accounts', label: 'Accounts', icon: Wallet },
  { to: '/budgets', label: 'Budgets', icon: Target },
  { to: '/reports', label: 'Reports', icon: ChartPie },
  { to: '/settings', label: 'Settings', icon: Settings },
]

// Dashboard is the only exact match; the rest highlight on their prefix.
const MOBILE_NAV = NAV.filter((n) => n.to !== '/settings' && n.to !== '/reports')

export function AppShell({ children }: { children: ReactNode }) {
  const [addOpen, setAddOpen] = useState(false)
  const { pathname } = useRouterState({ select: (s) => s.location })
  const reduceMotion = useReducedMotion()

  return (
    <div className="min-h-dvh lg:flex">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header onAdd={() => setAddOpen(true)} />
        <motion.main
          key={pathname}
          initial={reduceMotion ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="mx-auto w-full max-w-6xl flex-1 px-4 pt-4 pb-24 sm:px-6 lg:pb-10"
        >
          {children}
        </motion.main>
        <MobileNav onAdd={() => setAddOpen(true)} />
      </div>
      <AddTransactionDialog open={addOpen} onOpenChange={setAddOpen} />
    </div>
  )
}

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5 rounded-lg px-1 py-1">
      <span className="brand-tile grid size-8 shrink-0 place-items-center rounded-lg">
        <svg viewBox="0 0 32 32" className="size-5" aria-hidden>
          <path d="M6 20c4-6 6 2 10-4s6 2 10-4" stroke="white" strokeWidth="3" strokeLinecap="round" fill="none" />
        </svg>
      </span>
      <span className="text-ink font-display text-base font-semibold tracking-tight">Arus</span>
    </Link>
  )
}

function Sidebar() {
  const { pathname } = useRouterState({ select: (s) => s.location })
  return (
    <aside className="glass sticky top-0 hidden h-dvh w-60 shrink-0 border-r lg:flex lg:flex-col">
      <div className="px-4 py-4">
        <Brand />
      </div>
      <div className="px-3 pb-3">
        <WorkspaceSwitcher />
      </div>
      <nav className="flex-1 space-y-0.5 px-3" aria-label="Main">
        {NAV.map((item) => {
          const active = item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active ? 'page' : undefined}
              className={cn(
                'relative flex items-center gap-2.5 rounded-control px-3 py-2 text-sm font-semibold transition-colors',
                active ? 'text-accent-ink' : 'text-ink-soft hover:bg-surface-sunken hover:text-ink',
              )}
            >
              {active ? (
                <motion.span
                  layoutId="sidebar-pill"
                  className="bg-accent-soft absolute inset-0 rounded-control"
                  transition={{ type: 'spring', stiffness: 520, damping: 42 }}
                  aria-hidden
                />
              ) : null}
              <item.icon className="relative size-4 shrink-0" aria-hidden />
              <span className="relative">{item.label}</span>
            </Link>
          )
        })}
      </nav>
      <div className="p-3">
        <AccountMenu />
      </div>
    </aside>
  )
}

function Header({ onAdd }: { onAdd: () => void }) {
  const { canWrite } = useWorkspace()
  return (
    <header className="glass sticky top-0 z-30 border-b">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center gap-2 px-4 sm:px-6">
        <div className="lg:hidden">
          <Brand />
        </div>
        <div className="hidden lg:block">
          <MonthSelector />
        </div>
        <div className="flex-1" />
        <div className="lg:hidden">
          <WorkspaceSwitcher compact />
        </div>
        {canWrite ? (
          <Button variant="primary" size="sm" className="hidden lg:inline-flex" onClick={onAdd}>
            <Plus aria-hidden />
            Add transaction
          </Button>
        ) : null}
        <div className="lg:hidden">
          <AccountMenu compact />
        </div>
      </div>
      <div className="border-line border-t px-4 py-2 sm:px-6 lg:hidden">
        <MonthSelector />
      </div>
    </header>
  )
}

/**
 * Arrows step one month; the label opens a year-by-month grid for jumping
 * further. A native <input type="month"> would be the obvious choice, but
 * desktop Safari renders it as a plain text box.
 */
function MonthSelector() {
  const { month, step, isCurrent, setMonth } = useMonth()
  return (
    <div className="flex items-center gap-1">
      <Button variant="ghost" size="iconSm" aria-label="Previous month" onClick={() => step(-1)}>
        <ChevronLeft aria-hidden />
      </Button>
      <MonthPicker month={month} onPick={setMonth} />
      <Button variant="ghost" size="iconSm" aria-label="Next month" onClick={() => step(1)}>
        <ChevronRight aria-hidden />
      </Button>
      {!isCurrent ? (
        <Button
          variant="link"
          size="sm"
          className="ml-1"
          onClick={() => setMonth(startOfMonth(todayInJakarta()))}
        >
          Today
        </Button>
      ) : null}
    </div>
  )
}

export function MonthPicker({ month, onPick }: { month: string; onPick: (month: string) => void }) {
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
        <Button variant="ghost" size="sm" className="min-w-32 text-ink" aria-label="Choose month">
          <span aria-live="polite">{formatMonth(month)}</span>
          <ChevronDown className="size-3.5 opacity-60" aria-hidden />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          sideOffset={6}
          className="bg-surface-raised border-line dialog-pop z-50 w-64 rounded-control border p-2 shadow-lg"
        >
          <div className="flex items-center justify-between">
            <Button variant="ghost" size="iconSm" aria-label="Previous year" onClick={() => setYear(year - 1)}>
              <ChevronLeft aria-hidden />
            </Button>
            <span className="text-ink font-display text-sm font-semibold">{year}</span>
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
                    'rounded-control py-2 text-sm font-medium transition-colors',
                    selected
                      ? 'bg-accent-strong text-white dark:text-surface-sunken'
                      : 'text-ink hover:bg-surface-sunken',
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

function WorkspaceSwitcher({ compact }: { compact?: boolean }) {
  const { workspaces, active, setActive } = useWorkspace()
  if (!active) return null

  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          variant="secondary"
          size={compact ? 'sm' : 'md'}
          className={cn('justify-between gap-2', compact ? 'max-w-40' : 'w-full')}
        >
          <span className="truncate">{active.name}</span>
          <ChevronDown className="text-ink-faint shrink-0" aria-hidden />
        </Button>
      </MenuTrigger>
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

function AccountMenu({ compact }: { compact?: boolean }) {
  const { userId, email, signOut } = useSession()
  const { theme, setTheme } = useTheme()
  const profile = useProfile(userId ?? '')
  const name = profile.data?.display_name ?? null

  return (
    <Menu>
      <MenuTrigger asChild>
        <Button
          variant="ghost"
          size={compact ? 'iconSm' : 'md'}
          className={cn(!compact && 'w-full justify-start gap-2')}
          aria-label="Account menu"
        >
          <Avatar
            src={profile.data?.avatar_url}
            name={name}
            email={email}
            className="size-6 text-[10px]"
          />
          {!compact ? <span className="truncate text-sm">{name ?? email}</span> : null}
        </Button>
      </MenuTrigger>
      <MenuContent align="end">
        <MenuLabel>
          <span className="block truncate">{name ?? email}</span>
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
          Sign out
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

function MobileNav({ onAdd }: { onAdd: () => void }) {
  const { pathname } = useRouterState({ select: (s) => s.location })
  const { canWrite } = useWorkspace()

  return (
    <nav
      aria-label="Main"
      className="glass-strong fixed inset-x-0 bottom-0 z-30 flex items-stretch border-t px-1 pb-safe lg:hidden"
    >
      {MOBILE_NAV.map((item) => {
        const active = item.to === '/' ? pathname === '/' : pathname.startsWith(item.to)
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? 'page' : undefined}
            className={cn(
              'relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 pt-2 text-[11px] font-semibold',
              active ? 'text-accent-ink' : 'text-ink-soft',
            )}
          >
            {active ? (
              <motion.span
                layoutId="mobile-dot"
                className="bg-accent absolute top-1 h-1 w-6 rounded-full"
                transition={{ type: 'spring', stiffness: 520, damping: 42 }}
                aria-hidden
              />
            ) : null}
            <item.icon className="size-5" aria-hidden />
            {item.label}
          </Link>
        )
      })}
      {canWrite ? (
        <button
          type="button"
          onClick={onAdd}
          className="text-accent-ink flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 rounded-lg px-1 pt-2 text-[11px] font-medium"
        >
          <span className="bg-accent-strong grid size-7 place-items-center rounded-full text-white">
            <Plus className="size-4" aria-hidden />
          </span>
          Add
        </button>
      ) : null}
    </nav>
  )
}

function AddTransactionDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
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
              workspaceId={active.id}
              userId={userId}
              accounts={usable}
              categories={categories.data ?? []}
              defaultDate={isCurrentMonth ? undefined : month}
              onDone={() => onOpenChange(false)}
            />
          )}
        </DialogContent>
      ) : null}
    </Dialog>
  )
}
