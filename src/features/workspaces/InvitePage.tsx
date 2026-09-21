import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { CheckCircle2, ShieldOff } from 'lucide-react'
import { useState } from 'react'
import { qk } from '@/app/query'
import { Button } from '@/components/ui/button'
import { AuthMark, AuthShell, LoadingScreen, SignInScreen } from '@/features/auth/screens'
import { useSession, useWorkspace } from '@/features/auth/session'
import { messageFor } from '@/lib/errors'
import { supabase } from '@/lib/supabase'

/**
 * Accepting an invitation is the one authenticated route that is *not* behind
 * the approved-access gate: an invited person has no membership yet, so the
 * gate would otherwise lock them out of the very thing that grants access.
 * The database still decides -- accept_invitation() checks the token hash, the
 * expiry, and that the caller's verified email matches the invited address.
 */
export function InvitePage({ token }: { token: string }) {
  const { userId, email, loading, refetchAccess } = useSession()
  const { setActive } = useWorkspace()
  const client = useQueryClient()
  const navigate = useNavigate()
  const [done, setDone] = useState(false)

  const accept = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('accept_invitation', { p_token: token })
      if (error) throw error
      return data as { workspace_id: string; role: string }
    },
    onSuccess: (result) => {
      setDone(true)
      if (userId) void client.invalidateQueries({ queryKey: qk.workspaces(userId) })
      refetchAccess()
      setActive(result.workspace_id)
    },
  })

  if (loading) return <LoadingScreen label="Checking your invitation" />
  if (!userId) return <SignInScreen next={`/invite/${token}`} />

  if (done) {
    return (
      <AuthShell>
        <AuthMark />
        <div className="border-line bg-surface-raised rounded-[--radius-card] border p-6">
          <CheckCircle2 className="text-income size-6" aria-hidden />
          <h1 className="text-ink mt-3 text-lg font-semibold">You are in</h1>
          <p className="text-ink-soft mt-2 text-sm">
            The workspace has been added to your account and is now selected.
          </p>
          <Button className="mt-5" variant="primary" onClick={() => void navigate({ to: '/' })}>
            Go to the dashboard
          </Button>
        </div>
      </AuthShell>
    )
  }

  return (
    <AuthShell>
      <AuthMark />
      <div className="border-line bg-surface-raised rounded-[--radius-card] border p-6">
        <h1 className="text-ink text-lg font-semibold">You have been invited</h1>
        <p className="text-ink-soft mt-2 text-sm">
          You are signed in as <span className="text-ink font-medium">{email}</span>. An invitation
          only works for the address it was sent to. If that is not you, sign out and sign in with
          the invited address.
        </p>

        {accept.error ? (
          <div
            role="alert"
            className="border-expense/40 bg-expense-soft mt-4 flex gap-2 rounded-[--radius-control] border p-3"
          >
            <ShieldOff className="text-expense size-4 shrink-0" aria-hidden />
            <p className="text-ink-soft text-sm">{messageFor(accept.error)}</p>
          </div>
        ) : null}

        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="primary" loading={accept.isPending} onClick={() => accept.mutate()}>
            Accept invitation
          </Button>
          <Button variant="ghost" onClick={() => void navigate({ to: '/' })}>
            Not now
          </Button>
        </div>
      </div>
    </AuthShell>
  )
}
