import { useQuery, useQueryClient } from '@tanstack/react-query'
import type { Session } from '@supabase/supabase-js'
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { cancelWorkspace, clearSensitiveCache, qk } from '@/app/query'
import { HOME, isDemo, leaveDemo } from '@/lib/demo'
import { redirectTarget, supabase } from '@/lib/supabase'
import type { MemberRole, Workspace } from '@/types/database'

const ACTIVE_WORKSPACE_KEY = 'arus.workspace'

/** Which workspace opens next time. The sample writes nothing: this may be somebody's real choice. */
function remember(id: string | null) {
  if (isDemo) return
  try {
    if (id) localStorage.setItem(ACTIVE_WORKSPACE_KEY, id)
    else localStorage.removeItem(ACTIVE_WORKSPACE_KEY)
  } catch {
    /* private mode */
  }
}

export type WorkspaceMembership = Workspace & { role: MemberRole }

type SessionValue = {
  session: Session | null
  userId: string | null
  email: string | null
  /** null while still being determined. */
  approved: boolean | null
  loading: boolean
  error: unknown
  refetchAccess: () => void
  signOut: () => Promise<void>
}

type WorkspaceValue = {
  workspaces: WorkspaceMembership[]
  active: WorkspaceMembership | null
  setActive: (id: string) => void
  role: MemberRole | null
  canWrite: boolean
  isOwner: boolean
  loading: boolean
  error: unknown
  refetch: () => void
}

const SessionContext = createContext<SessionValue | null>(null)
const WorkspaceContext = createContext<WorkspaceValue | null>(null)

export function useSession(): SessionValue {
  const value = use(SessionContext)
  if (!value) throw new Error('useSession must be used inside <SessionProvider>')
  return value
}

export function useWorkspace(): WorkspaceValue {
  const value = use(WorkspaceContext)
  if (!value) throw new Error('useWorkspace must be used inside <SessionProvider>')
  return value
}

/** Throws rather than returning null; use inside routes that require one. */
export function useActiveWorkspace(): WorkspaceMembership {
  const { active } = useWorkspace()
  if (!active) throw new Error('No active workspace')
  return active
}

export async function signInWithGoogle(next?: string): Promise<void> {
  const { error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: redirectTarget(next ?? '/') },
  })
  if (error) throw error
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const client = useQueryClient()
  const [session, setSession] = useState<Session | null>(null)
  // For a stranger there is nothing to wait for, and index.html already shows the headline.
  const [ready, setReady] = useState('door' in document.documentElement.dataset)
  const [failed, setFailed] = useState<unknown>(null)
  const previousUser = useRef<string | null>(null)

  useEffect(() => {
    let alive = true
    void supabase.auth.getSession().then(
      ({ data }) => {
        if (!alive) return
        setSession(data.session)
        previousUser.current = data.session?.user.id ?? null
        setReady(true)
      },
      // In the sample: its files did not arrive. Without this it would say "Signing you in" for ever.
      (error: unknown) => {
        if (!alive) return
        setFailed(error)
        setReady(true)
      },
    )

    const { data: sub } = supabase.auth.onAuthStateChange((event, next) => {
      const nextUser = next?.user.id ?? null
      // Signing out, or switching to a different Google account, must leave
      // nothing of the previous person's financial data in memory.
      if (event === 'SIGNED_OUT' || (previousUser.current && previousUser.current !== nextUser)) {
        clearSensitiveCache(client)
        remember(null)
      }
      previousUser.current = nextUser
      setSession(next)
      setReady(true)
    })
    return () => {
      alive = false
      sub.subscription.unsubscribe()
    }
  }, [client])

  const userId = session?.user.id ?? null
  const email = session?.user.email ?? null

  /**
   * One call after sign-in: creates the profile row and, for any verified
   * address, the personal workspace. The browser cannot grant
   * itself access - this just reports whether the database did.
   */
  const access = useQuery({
    queryKey: userId ? qk.bootstrap(userId) : ['bootstrap', 'anonymous'],
    enabled: Boolean(userId),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('bootstrap_me')
      if (error) throw error
      return data as { approved: boolean; email: string }
    },
  })

  const approved = userId ? (access.data?.approved ?? null) : false

  const workspaces = useQuery({
    queryKey: userId ? qk.workspaces(userId) : ['workspaces', 'anonymous'],
    enabled: Boolean(userId) && approved === true,
    queryFn: async (): Promise<WorkspaceMembership[]> => {
      const { data, error } = await supabase
        .from('workspace_members')
        .select('role, workspaces!inner(id, name, kind, created_by, created_at, updated_at)')
        // The policy shows co-members' rows too: without this a family of three
        // sees its workspace three times, with somebody else's role first.
        .eq('user_id', userId!)
        .order('created_at', { ascending: true })
      if (error) throw error
      return (data ?? []).map((row) => {
        const ws = row.workspaces as unknown as Workspace
        return { ...ws, role: row.role as MemberRole }
      })
    },
  })

  const list = useMemo(() => {
    const rows = workspaces.data ?? []
    // Personal first, then shared alphabetically: a stable, predictable order.
    return [...rows].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'personal' ? -1 : 1
      return a.name.localeCompare(b.name)
    })
  }, [workspaces.data])

  const [activeId, setActiveId] = useState<string | null>(() => {
    // Rina also has an empty personal workspace, and that one would open first.
    if (isDemo) return HOME
    try {
      return localStorage.getItem(ACTIVE_WORKSPACE_KEY)
    } catch {
      return null
    }
  })

  // If the stored workspace is gone (membership revoked, or a different
  // account), fall back to the first one this person actually belongs to.
  const active = useMemo(
    () => list.find((w) => w.id === activeId) ?? list[0] ?? null,
    [list, activeId],
  )

  const setActive = useCallback(
    (id: string) => {
      setActiveId((current) => {
        if (current === id) return current
        // Abort anything still in flight for the workspace we are leaving, so
        // a slow response cannot paint into the new workspace's screens.
        cancelWorkspace(client, current)
        return id
      })
      remember(id)
    },
    [client],
  )

  const signOut = useCallback(async () => {
    if (isDemo) return leaveDemo()
    await supabase.auth.signOut()
    clearSensitiveCache(client)
  }, [client])

  const sessionValue = useMemo<SessionValue>(
    () => ({
      session,
      userId,
      email,
      approved,
      loading: !ready || (Boolean(userId) && access.isLoading),
      error: failed ?? access.error,
      refetchAccess: () => void access.refetch(),
      signOut,
    }),
    [session, userId, email, approved, ready, failed, access, signOut],
  )

  const workspaceValue = useMemo<WorkspaceValue>(
    () => ({
      workspaces: list,
      active,
      setActive,
      role: active?.role ?? null,
      canWrite: active?.role === 'owner' || active?.role === 'editor',
      isOwner: active?.role === 'owner',
      loading: workspaces.isLoading,
      error: workspaces.error,
      refetch: () => void workspaces.refetch(),
    }),
    [list, active, setActive, workspaces],
  )

  return (
    <SessionContext value={sessionValue}>
      <WorkspaceContext value={workspaceValue}>{children}</WorkspaceContext>
    </SessionContext>
  )
}
