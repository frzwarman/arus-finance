import type { ReactNode } from 'react'
import {
  Link,
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  useParams,
} from '@tanstack/react-router'
import { AppShell } from '@/app/AppShell'
import { MonthProvider } from '@/app/month'
import { AccountsPage } from '@/features/accounts/AccountsPage'
import { Button } from '@/components/ui/button'
import {
  AccessErrorScreen,
  AuthPanel,
  AuthShell,
  EmailNotVerifiedScreen,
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
 * The access gate. A session gets past this once `bootstrap_me()` reports the
 * address is approved (any verified email), which also creates the personal
 * workspace. The real enforcement is RLS; this just decides what to render.
 */
function Gate() {
  const { userId, approved, loading, error } = useSession()
  const { loading: workspacesLoading, workspaces } = useWorkspace()

  if (!isConfigured) return <NotConfiguredScreen />
  if (loading) return <LoadingScreen label="Signing you in" />
  if (!userId) return <SignInScreen />
  if (error) return <AccessErrorScreen error={error} />
  if (approved !== true) return <EmailNotVerifiedScreen />
  if (workspacesLoading) return <LoadingScreen label="Loading your workspaces" />
  // An approved bootstrap always creates the personal workspace, so this is a
  // fault, not a state a person can be in.
  if (workspaces.length === 0) {
    return <AccessErrorScreen error={new Error('No workspace was found for your account.')} />
  }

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
    <AuthShell>
      <AuthPanel>
        <h1 className="text-ink text-2xl leading-tight">Page not found</h1>
        <p className="text-ink-soft mt-2 text-sm">That address does not exist in Arus.</p>
        <Button variant="primary" className="mt-5" asChild>
          <Link to="/">Go to Home</Link>
        </Button>
      </AuthPanel>
    </AuthShell>
  )
}

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
