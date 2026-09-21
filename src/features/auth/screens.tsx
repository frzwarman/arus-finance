import { AlertTriangle, LogOut, ShieldOff, Loader2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { messageFor } from '@/lib/errors'
import { signInWithGoogle, useSession } from './session'

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="bg-surface flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">{children}</div>
    </div>
  )
}

function Mark() {
  return (
    <div className="mb-6 flex items-center gap-2.5">
      <span className="bg-accent-strong grid size-9 place-items-center rounded-xl">
        <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
          <path
            d="M6 20c4-6 6 2 10-4s6 2 10-4"
            stroke="white"
            strokeWidth="3"
            strokeLinecap="round"
            fill="none"
          />
        </svg>
      </span>
      <span className="text-ink text-lg font-semibold tracking-tight">Arus</span>
    </div>
  )
}

export function LoadingScreen({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="bg-surface grid min-h-dvh place-items-center" role="status" aria-live="polite">
      <Loader2 className="text-ink-faint size-6 animate-spin" aria-hidden />
      <span className="sr-only">{label}</span>
    </div>
  )
}

export function SignInScreen({ next }: { next?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <Shell>
      <Mark />
      <h1 className="text-ink text-2xl font-semibold tracking-tight">Sign in to Arus</h1>
      <p className="text-ink-soft mt-2 text-sm">
        Arus is private. Signing in confirms who you are; access to a workspace is granted
        separately by an owner.
      </p>

      <Button
        variant="primary"
        size="lg"
        className="mt-6 w-full"
        loading={busy}
        onClick={async () => {
          setBusy(true)
          setError(null)
          try {
            await signInWithGoogle(next)
          } catch (err) {
            setError(messageFor(err, 'Could not start sign-in.'))
            setBusy(false)
          }
        }}
      >
        <GoogleMark />
        Continue with Google
      </Button>

      {error ? (
        <p role="alert" className="text-expense mt-3 text-sm">
          {error}
        </p>
      ) : null}
    </Shell>
  )
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path
        fill="currentColor"
        d="M23 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.16a5.3 5.3 0 0 1-2.29 3.46v2.88h3.7C21.72 18.8 23 15.8 23 12.27Z"
      />
      <path
        fill="currentColor"
        opacity=".75"
        d="M12 23.5c3.1 0 5.7-1.03 7.57-2.8l-3.7-2.88c-1.03.69-2.35 1.1-3.87 1.1-2.98 0-5.5-2.01-6.4-4.72H1.77v2.97A11.5 11.5 0 0 0 12 23.5Z"
      />
      <path
        fill="currentColor"
        opacity=".5"
        d="M5.6 14.2a6.9 6.9 0 0 1 0-4.4V6.83H1.77a11.5 11.5 0 0 0 0 10.34L5.6 14.2Z"
      />
      <path
        fill="currentColor"
        opacity=".85"
        d="M12 4.75c1.68 0 3.19.58 4.38 1.72l3.28-3.28C17.7 1.3 15.1.25 12 .25A11.5 11.5 0 0 0 1.77 6.83L5.6 9.8c.9-2.71 3.42-5.05 6.4-5.05Z"
      />
    </svg>
  )
}

/**
 * Shown when a signed-in person is not on the allowlist and has no membership.
 * They can see nothing else: no workspace, no navigation, no financial data.
 */
export function AccessNotGrantedScreen() {
  const { email, signOut, refetchAccess } = useSession()
  return (
    <Shell>
      <Mark />
      <div className="border-line bg-surface-raised rounded-[--radius-card] border p-6">
        <ShieldOff className="text-ink-faint size-6" aria-hidden />
        <h1 className="text-ink mt-3 text-lg font-semibold">Access not granted</h1>
        <p className="text-ink-soft mt-2 text-sm">
          You are signed in as <span className="text-ink font-medium">{email}</span>, but this
          address has not been given access to any workspace.
        </p>
        <p className="text-ink-soft mt-2 text-sm">
          If you were sent an invitation link, open that link while signed in with this address. An
          invitation is only valid for the address it was issued to.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="secondary" onClick={refetchAccess}>
            Check again
          </Button>
          <Button variant="ghost" onClick={() => void signOut()}>
            <LogOut aria-hidden />
            Sign out
          </Button>
        </div>
      </div>
    </Shell>
  )
}

/** .env.local has not been filled in. Nothing can work; say exactly why. */
export function NotConfiguredScreen() {
  return (
    <Shell>
      <Mark />
      <div className="border-warn/40 bg-warn-soft rounded-[--radius-card] border p-6">
        <AlertTriangle className="text-warn size-6" aria-hidden />
        <h1 className="text-ink mt-3 text-lg font-semibold">Supabase is not configured</h1>
        <p className="text-ink-soft mt-2 text-sm">
          Copy <code className="font-mono text-xs">.env.example</code> to{' '}
          <code className="font-mono text-xs">.env.local</code> and set{' '}
          <code className="font-mono text-xs">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono text-xs">VITE_SUPABASE_ANON_KEY</code>, then restart the dev
          server. See the Setup section of the README.
        </p>
      </div>
    </Shell>
  )
}

export function AccessErrorScreen({ error }: { error: unknown }) {
  const { signOut, refetchAccess } = useSession()
  return (
    <Shell>
      <Mark />
      <div className="border-expense/40 bg-expense-soft rounded-[--radius-card] border p-6">
        <AlertTriangle className="text-expense size-6" aria-hidden />
        <h1 className="text-ink mt-3 text-lg font-semibold">Could not check your access</h1>
        <p className="text-ink-soft mt-2 text-sm">{messageFor(error)}</p>
        <div className="mt-5 flex gap-2">
          <Button variant="secondary" onClick={refetchAccess}>
            Try again
          </Button>
          <Button variant="ghost" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </div>
    </Shell>
  )
}

export { Shell as AuthShell, Mark as AuthMark }
