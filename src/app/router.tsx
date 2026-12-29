import { Suspense, lazy } from 'react'
import { toast } from 'sonner'
import {
  Link,
  Outlet,
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  useParams,
  type RouteComponent,
} from '@tanstack/react-router'
import { AppShell } from '@/app/AppShell'
import { MonthProvider } from '@/app/month'
import { AccountsPage } from '@/features/accounts/AccountsPage'
import { Button } from '@/components/ui/button'
import { ErrorState, Skeleton } from '@/components/ui/feedback'
import { PageHeader } from '@/components/ui/page'
import {
  AccessErrorScreen,
  AuthPanel,
  AuthShell,
  EmailNotVerifiedScreen,
  LoadingScreen,
  SampleOnlyScreen,
  SignInOffScreen,
  SignInScreen,
} from '@/features/auth/screens'
import { useSession, useWorkspace } from '@/features/auth/session'
import { BudgetsPage } from '@/features/budgets/BudgetsPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { CategoriesPage } from '@/features/settings/CategoriesPage'
import { SettingsPage } from '@/features/settings/SettingsPage'
import { WorkspacesPage } from '@/features/settings/WorkspacesPage'
import { TransactionsPage } from '@/features/transactions/TransactionsPage'
import { InvitePage } from '@/features/workspaces/InvitePage'
import { isDemo } from '@/lib/demo'
import { isConfigured } from '@/lib/supabase'

/** Only in the sample household, so a normal visit never fetches it. */
const SampleBar = lazy(() => import('@/app/SampleBar'))

const rootRoute = createRootRoute({
  component: () => (
    <>
      {isDemo ? (
        <Suspense fallback={<div className="bg-ink dark:bg-surface-sunken sticky top-0 z-40 h-(--bar)" />}>
          <SampleBar />
        </Suspense>
      ) : null}
      <Outlet />
    </>
  ),
})

/** Nobody can sign in at this address: there is no database behind it. */
const sampleOnly = !isConfigured && !isDemo

/**
 * The access gate. A session gets past this once `bootstrap_me()` reports the
 * address is approved (any verified email), which also creates the personal
 * workspace. The real enforcement is RLS; this just decides what to render.
 */
function Gate() {
  const { userId, approved, loading, error } = useSession()
  const { loading: workspacesLoading, workspaces } = useWorkspace()

  if (sampleOnly) return <SampleOnlyScreen />
  if (loading) return <LoadingScreen label={isDemo ? 'Opening the sample household' : 'Signing you in'} />
  if (error && !userId) throw error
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

function route<P extends string>(path: P, component: RouteComponent, pendingComponent?: RouteComponent) {
  return createRoute({ getParentRoute: () => appRoute, path, component, pendingComponent, pendingMs: 150 })
}

function ReportsPending() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading reports">
      <PageHeader title="Reports" />
      <Skeleton className="h-96 rounded-card" />
    </div>
  )
}

/**
 * The chart library is a quarter of the app's script, and only Reports draws
 * with it. The error gets our own words, because at its own the router reloads
 * the page, and without a connection the whole app would be gone.
 */
const reportsPage = () =>
  import('@/features/reports/ReportsPage').catch((cause: unknown) => {
    throw new Error('Reports did not arrive.', { cause })
  })

const inviteRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/invite/$token',
  component: function InviteRoute() {
    const { token } = useParams({ from: '/invite/$token' })
    if (sampleOnly) return <SignInOffScreen />
    return <InvitePage token={token} />
  },
})

export const routeTree = rootRoute.addChildren([
  inviteRoute,
  appRoute.addChildren([
    route('/', DashboardPage),
    createRoute({
      getParentRoute: () => appRoute,
      path: '/transactions',
      component: TransactionsPage,
      // One category of the month: where the rows of Home's river lead.
      validateSearch: ({ category }: Record<string, unknown>): { category?: string } =>
        typeof category === 'string' ? { category } : {},
    }),
    route('/accounts', AccountsPage),
    route('/budgets', BudgetsPage),
    route('/reports', lazyRouteComponent(reportsPage, 'ReportsPage'), ReportsPending),
    route('/settings', SettingsPage),
    route('/settings/categories', CategoriesPage),
    route('/settings/workspaces', WorkspacesPage),
  ]),
])

export const router = createRouter({
  routeTree,
  basepath: isDemo ? '/demo' : '/',
  defaultPreload: 'intent',
  defaultErrorComponent: PageError,
  defaultNotFoundComponent: NotFound,
})

/** A page that did not load or broke while it was drawn. What is around it stays. */
function PageError() {
  // Only a page load fetches the file again, and without a connection that would take the whole app away.
  const again = () => void fetch('/').then(() => location.reload(), () => toast.error('Still no connection'))
  return (
    <div className="mx-auto w-full max-w-xl p-4">
      <ErrorState title="This page did not load" message="Check your connection, then try again." onRetry={again} />
    </div>
  )
}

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
