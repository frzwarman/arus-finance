import { LogOut } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { WaveMark } from '@/components/wave-mark'
import { Waves } from '@/components/waves'
import { Button } from '@/components/ui/button'
import { messageFor } from '@/lib/errors'
import { signInWithGoogle, useSession } from './session'

/**
 * Every screen outside the app (sign-in, verification, errors, invitations,
 * not found) opens like Home does: a jade band with the Arus wave mark, and a
 * card riding up over its edge.
 */
function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh pb-10">
      <div className="band relative h-[40dvh] min-h-64 overflow-hidden rounded-b-[2.5rem]">
        <Waves className="h-32" />
        <div className="mx-auto flex h-full max-w-md flex-col px-5 pt-6">
          <Mark />
          <div className="grid flex-1 place-items-center pb-16">
            <WaveMark onBand className="w-48" />
          </div>
        </div>
      </div>
      <div className="relative z-10 mx-auto -mt-20 w-full max-w-md px-4">{children}</div>
    </div>
  )
}

function Mark() {
  return (
    <div className="flex items-center gap-2.5">
      <span className="grid size-9 place-items-center rounded-xl bg-white/15">
        <svg viewBox="0 0 32 32" className="size-6" aria-hidden>
          <path d="M6 20c4-6 6 2 10-4s6 2 10-4" stroke="white" strokeWidth="3" strokeLinecap="round" fill="none" />
        </svg>
      </span>
      <span className="text-lg font-extrabold tracking-tight text-white" translate="no">
        Arus
      </span>
    </div>
  )
}

/** The card that sits on the band. */
function Panel({ children }: { children: ReactNode }) {
  return <div className="panel rounded-card border p-6">{children}</div>
}

/** The currents run faster here: they are standing in for a spinner. */
export function LoadingScreen({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-live="polite">
      <WaveMark period={1.4} className="w-24" />
      <span className="sr-only">{label}</span>
    </div>
  )
}

export function SignInScreen({ next }: { next?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  return (
    <Shell>
      <Panel>
        <h1 className="text-ink text-3xl leading-[1.1] sm:text-4xl">See where your money flows</h1>
        <p className="text-ink-soft mt-3 text-sm">
          Sign in to get your own private workspace. Shared workspaces are joined by invitation.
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
          <p role="alert" className="text-expense mt-3 text-sm font-medium">
            {error}
          </p>
        ) : null}
      </Panel>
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
 * Shown when bootstrap_me() reports approved:false, which now only happens when
 * the sign-in carries no verified email. Nothing else is reachable from here.
 */
export function EmailNotVerifiedScreen() {
  const { email, signOut, refetchAccess } = useSession()
  return (
    <Shell>
      <Panel>
        <h1 className="text-ink text-2xl leading-tight">Verify your email address</h1>
        <p className="text-ink-soft mt-2 text-sm">
          You are signed in as <span className="text-ink font-semibold">{email}</span>, but this
          address has not been verified, so Arus cannot create your workspace.
        </p>
        <p className="text-ink-soft mt-2 text-sm">
          Verify the address with your sign-in provider, or sign out and continue with Google
          instead, then check again.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button variant="primary" onClick={refetchAccess}>
            Check again
          </Button>
          <Button variant="ghost" onClick={() => void signOut()}>
            <LogOut aria-hidden />
            Sign out
          </Button>
        </div>
      </Panel>
    </Shell>
  )
}

/** .env.local has not been filled in. Nothing can work; say exactly why. */
export function NotConfiguredScreen() {
  return (
    <Shell>
      <Panel>
        <h1 className="text-ink text-2xl leading-tight">Supabase is not configured</h1>
        <p className="text-ink-soft mt-2 text-sm">
          Copy <code className="font-mono text-xs">.env.example</code> to{' '}
          <code className="font-mono text-xs">.env.local</code> and set{' '}
          <code className="font-mono text-xs">VITE_SUPABASE_URL</code> and{' '}
          <code className="font-mono text-xs">VITE_SUPABASE_ANON_KEY</code>, then restart the dev
          server. See the Setup section of the README.
        </p>
      </Panel>
    </Shell>
  )
}

export function AccessErrorScreen({ error }: { error: unknown }) {
  const { signOut, refetchAccess } = useSession()
  return (
    <Shell>
      <Panel>
        <h1 className="text-ink text-2xl leading-tight">Could not check your access</h1>
        <p className="text-ink-soft mt-2 text-sm">{messageFor(error)}</p>
        <div className="mt-5 flex gap-2">
          <Button variant="primary" onClick={refetchAccess}>
            Try again
          </Button>
          <Button variant="ghost" onClick={() => void signOut()}>
            Sign out
          </Button>
        </div>
      </Panel>
    </Shell>
  )
}

export { Shell as AuthShell, Panel as AuthPanel }
