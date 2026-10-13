import { QueryClient } from '@tanstack/react-query'
import { isDenied } from '@/lib/errors'

/**
 * Cache keys.
 *
 * Everything that depends on who is signed in starts with the user id, and
 * everything that depends on the workspace starts with ['ws', workspaceId].
 * Two consequences we rely on:
 *
 *  - No query can ever be served from another user's or workspace's cache.
 *  - Switching workspace can cancel the outgoing requests of the previous one
 *    with a single prefix match (see cancelWorkspace below).
 */
export const qk = {
  session: ['session'] as const,
  bootstrap: (userId: string) => ['user', userId, 'bootstrap'] as const,
  profile: (userId: string) => ['user', userId, 'profile'] as const,
  workspaces: (userId: string) => ['user', userId, 'workspaces'] as const,

  ws: (workspaceId: string) => ['ws', workspaceId] as const,
  members: (w: string) => ['ws', w, 'members'] as const,
  invitations: (w: string) => ['ws', w, 'invitations'] as const,
  accounts: (w: string) => ['ws', w, 'accounts'] as const,
  balances: (w: string) => ['ws', w, 'balances'] as const,
  categories: (w: string) => ['ws', w, 'categories'] as const,
  transactions: (w: string, filters: unknown) => ['ws', w, 'transactions', filters] as const,
  totals: (w: string, filters: unknown) => ['ws', w, 'totals', filters] as const,
  spending: (w: string, from: string, to: string) => ['ws', w, 'spending', from, to] as const,
  series: (w: string, months: number, anchor: string) => ['ws', w, 'series', months, anchor] as const,
  budgets: (w: string, month: string) => ['ws', w, 'budgets', month] as const,
  audit: (w: string, entityId: string) => ['ws', w, 'audit', entityId] as const,
  quickAddTokens: (w: string) => ['ws', w, 'quickAddTokens'] as const,
  quickAddLayouts: (w: string) => ['ws', w, 'quickAddLayouts'] as const,
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // No realtime subscription, so a short stale window is plenty while
        // Arus is in front and keeps us well inside the free-tier budget.
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        // Data also changes outside the app (an iPhone quick add, another
        // member), so the visible screen re-reads whenever Arus comes back to
        // the front -- even inside the stale window, since a back-tap takes
        // seconds.
        refetchOnWindowFocus: 'always',
        retry: (failureCount, error) => !isDenied(error) && failureCount < 2,
      },
      mutations: { retry: false },
    },
  })
}

/**
 * placeholderData for workspace queries: while a new month or range loads,
 * keep showing the last result so the screen does not flash skeletons, but
 * only if it came from the same workspace. Workspace keys carry the id at
 * index 1, so a switch never paints the previous workspace's numbers.
 */
export function keepInWorkspace(workspaceId: string) {
  return <T,>(previous: T | undefined, previousQuery: { queryKey: readonly unknown[] } | undefined) =>
    previousQuery?.queryKey[1] === workspaceId ? previous : undefined
}

/**
 * Called when the active workspace changes. In-flight requests for the old
 * workspace are aborted so a slow response cannot land in the new one's UI.
 */
export function cancelWorkspace(client: QueryClient, workspaceId: string | null): void {
  if (!workspaceId) return
  void client.cancelQueries({ queryKey: qk.ws(workspaceId) })
}

/** Called on sign-out and on account switch. Nothing financial survives it. */
export function clearSensitiveCache(client: QueryClient): void {
  client.cancelQueries().finally(() => {
    client.clear()
  })
}
