import type { ReactNode } from 'react'
import {
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  useParams,
} from '@tanstack/react-router'
import { AppShell } from '@/app/AppShell'
import { MonthProvider } from '@/app/month'
import { AccountsPage } from '@/features/accounts/AccountsPage'
import {
  AccessErrorScreen,
  AccessNotGrantedScreen,
  LoadingScreen,
  NotConfiguredScreen,
  SignInScreen,
} from '@/features/auth/screens'
import { useSession, useWorkspace } from '@/features/auth/session'
import { BudgetsPage } from '@/features/budgets/BudgetsPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { ReportsPage } from '@/features/reports/ReportsPage'
import { CategoriesPage } from '@/features/settings/CategoriesPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { WorkspacesPage } from '@/features/settings/WorkspacesPage'
import { TransactionsPage } from '@/features/transactions/TransactionsPage'
import { InvitePage } from '@/features/workspaces/InvitePage'
import { isConfigured } from '@/lib/supabase'

const rootRoute = createRootRoute({ component: Outlet })

/**
 * The access gate. Signing in on its own grants nothing: a session only gets
 * past this if `bootstrap_me()` reports that the database recognises the
 * address. The real enforcement is RLS; this just decides what to render.
 */
function Gate() {
  const { userId, approved, loading, error } = useSession()
  const { loading: workspacesLoading, workspaces } = useWorkspace()

  if (!isConfigured) return <NotConfiguredScreen />
  if (loading) return <LoadingScreen label="Signing you in" />
  if (!userId) return <SignInScreen />
  if (error) return <AccessErrorScreen error={error} />
  if (approved !== true) return <AccessNotGrantedScreen />
  if (workspacesLoading) return <LoadingScreen label="Loading your workspaces" />
  // Approved but no membership at all: the same dead end, same screen.
  if (workspaces.length === 0) return <AccessNotGrantedScreen />

  return (
    <MonthProvider>
      <AppShell>
        <Outlet />
      </AppShell>
    </MonthProvider>
  )
}

const appRoute = createRoute({ getParentRoute: () => rootRoute, id: 'app', component: Gate })

function route<P extends string>(path: P, component: () => ReactNode) {
  return createRoute({ getParentRoute: () => appRoute, path, component })
}

const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invite/$token',
  component: function InviteRoute() {
    const { token } = useParams({ from: '/invite/$token' })
    if (!isConfigured) return <NotConfiguredScreen />
    return <InvitePage token={token} />
  },
})

export const routeTree = rootRoute.addChildren([
  inviteRoute,
  appRoute.addChildren([
    route('/', DashboardPage),
    route('/transactions', TransactionsPage),
    route('/accounts', AccountsPage),
    route('/budgets', BudgetsPage),
    route('/reports', ReportsPage),
    route('/settings', SettingsPage),
    route('/settings/categories', CategoriesPage),
    route('/settings/workspaces', WorkspacesPage),
  ]),
])

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  defaultNotFoundComponent: NotFound,
})

function NotFound() {
  return (
    <div className="p-10 text-center">
      <h1 className="text-ink text-lg font-semibold">Page not found</h1>
      <p className="text-ink-soft mt-1 text-sm">
        That address does not exist in Arus.{' '}
        <a className="text-accent underline" href="/">
          Go to the dashboard
        </a>
        .
      </p>
    </div>
  )
}

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
