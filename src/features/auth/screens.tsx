import { ArrowRight, LogOut, Pause, Play } from 'lucide-react'
import { useReducedMotion } from 'motion/react'
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react'
import { RunningMoney } from '@/components/money'
import { WaveMark } from '@/components/wave-mark'
import { Waves } from '@/components/waves'
import { Button } from '@/components/ui/button'
import type { CategoryLike } from '@/features/categories/visual'
import { MonthFlow } from '@/features/dashboard/MonthFlow'
import { SAMPLE_YEAR, enterDemo } from '@/lib/demo'
import { messageFor } from '@/lib/errors'
import { formatIDR } from '@/lib/money'
import { cn } from '@/lib/utils'
import { signInWithGoogle, useSession } from './session'

/**
 * Every screen outside the app (sign-in, verification, errors, invitations,
 * not found) opens like Home does: a jade band with the Arus wave mark, and a
 * card riding up over its edge.
 */
function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-[calc(100dvh-var(--bar))] pb-10">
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

/**
 * The currents run faster here: they are standing in for a spinner. In the
 * middle of the whole screen, the sample's bar included, where index.html
 * has already drawn the mark.
 */
export function LoadingScreen({ label = 'Loading' }: { label?: string }) {
  return (
    <div className="-mt-(--bar) grid min-h-dvh place-items-center" role="status" aria-live="polite">
      <WaveMark period={1.4} className="w-24" />
      <span className="sr-only">{label}</span>
    </div>
  )
}

const SAMPLE_LANES = ['Bills', 'Transport', 'Groceries', 'Education', 'Everything else']
const SAMPLE_LOOKS = new Map<string, CategoryLike>(
  ['receipt', 'bus', 'shopping-cart', 'graduation-cap'].map((icon, i) => [SAMPLE_LANES[i]!, { name: SAMPLE_LANES[i]!, icon, kind: 'expense', color: null }]),
)
const MONTHS = SAMPLE_YEAR.map((_, i) => new Date(2026, i).toLocaleDateString('en', { month: 'long' }))
const MOST = Math.max(...SAMPLE_YEAR.map(([income]) => income))

/**
 * The first thing a stranger sees: a year of money, pouring out of the band and
 * across the page, month after month. `door` is the sign-in panel; without it
 * the sample is the only way in, and the river is all there is to see.
 */
function FrontPage({ door }: { door?: ReactNode }) {
  const quiet = useReducedMotion()
  const [at, setAt] = useState(quiet ? 11 : 0)
  const [playing, setPlaying] = useState(!quiet)
  const [income, ...spent] = SAMPLE_YEAR[at]!

  useEffect(() => {
    if (!playing) return
    // January waits for the water to arrive.
    const next = setTimeout(() => setAt((at + 1) % 12), at === 0 ? 3200 : 2700)
    return () => clearTimeout(next)
  }, [at, playing])

  return (
    <main className="relative flex min-h-dvh flex-col overflow-hidden lg:min-h-[max(100dvh,44rem)] lg:px-18 lg:pb-10">
      <div className="relative px-5 pt-3.5 pb-2.5 lg:contents">
        <div className="band absolute inset-0 rounded-br-[2.5rem] lg:bottom-auto lg:h-[31%] lg:rounded-none">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="text-surface absolute -bottom-px hidden h-2/5 w-full lg:block" aria-hidden>
            <path d="M0 100V74C16 74 24 98 42 62C58 28 80 74 100 12V100Z" fill="currentColor" />
          </svg>
        </div>
        <div className="relative z-10 mx-auto w-full max-w-xl lg:mx-0 lg:max-w-none lg:pt-6">
          <Mark />
          <h1 className="mt-2.5 mb-3 text-[2.625rem] leading-[1.02] tracking-[-0.035em] text-white lg:mt-6 lg:text-[clamp(3.25rem,5.3vw,6.5rem)] lg:leading-none">
            See where your money flows
          </h1>
        </div>
        {door ? (
          <div className="panel rounded-card relative z-10 mx-auto mb-3 max-w-xl border p-5 shadow-(--shadow-float) lg:absolute lg:top-[clamp(13.5rem,30vh,20rem)] lg:left-18 lg:mb-0 lg:w-100 lg:p-6">
            {door}
          </div>
        ) : null}
        <p className="lg:text-ink-soft relative z-10 mx-auto w-full max-w-xl text-sm font-semibold text-white lg:mx-0 lg:mt-auto lg:text-base">
          Sample income in <b className="lg:text-ink font-extrabold">{MONTHS[at]}</b>
          <RunningMoney value={income} className="lg:text-ink mt-1 block text-[2rem] leading-none font-extrabold tracking-[-0.035em] lg:mt-0 lg:text-[clamp(2.25rem,3.4vw,4.25rem)]" />
        </p>
      </div>
      <MonthFlow
        wide
        still={!playing}
        income={income}
        full={MOST}
        spending={spent.map((total, i) => ({ categoryId: SAMPLE_LANES[i]!, name: SAMPLE_LANES[i]!, total }))}
        categories={SAMPLE_LOOKS}
        className="mx-auto min-h-78 w-full max-w-xl flex-1 pr-5 lg:absolute lg:inset-x-0 lg:top-[33%] lg:bottom-9 lg:max-w-none lg:grid-cols-[1fr_clamp(15rem,17vw,21rem)] lg:pr-18"
      />
      <div className="relative z-10 mx-auto w-full max-w-xl px-5 pt-2.5 pb-4 lg:mx-0 lg:w-[clamp(20rem,24vw,28rem)] lg:p-0 lg:pt-4">
        <div className="flex items-center gap-3">
          <Button size="icon" className="shrink-0" aria-label={playing ? 'Pause the year' : 'Play the year'} onClick={() => setPlaying(!playing)}>
            {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
          </Button>
          {/* Twelve small columns to look at, one plain slider to use. */}
          <div className="has-focus-visible:outline-accent relative h-11 flex-1 rounded-lg has-focus-visible:outline-2 has-focus-visible:outline-offset-4">
            <div className="flex h-full gap-1" aria-hidden>
              {SAMPLE_YEAR.map(([amount], i) => (
                <span key={i} className={cn('flex flex-1 flex-col justify-end text-center text-xs leading-4 font-bold', i === at ? 'text-ink' : 'text-ink-soft')}>
                  <span className={cn('rounded-sm transition-colors', i === at ? 'bg-accent-strong' : 'bg-line-strong')} style={{ height: `${(amount / MOST) * 1.625}rem` }} />
                  {MONTHS[i]![0]}
                </span>
              ))}
            </div>
            <input
              type="range"
              max={11}
              value={at}
              onChange={(e) => {
                setPlaying(false)
                setAt(Number(e.target.value))
              }}
              aria-label="Month"
              aria-valuetext={`${MONTHS[at]}, income ${formatIDR(income)}`}
              className="absolute inset-0 size-full cursor-pointer opacity-0"
            />
          </div>
        </div>
        {door ? null : <SampleButton variant="primary" className="mt-2.5 w-full lg:mt-4" />}
      </div>
    </main>
  )
}

function SampleButton({ className, ...props }: ComponentProps<typeof Button>) {
  const [busy, setBusy] = useState(false)
  // Back shows this page as it was left, and it was left busy.
  useEffect(() => {
    const back = () => setBusy(false)
    addEventListener('pageshow', back)
    return () => removeEventListener('pageshow', back)
  }, [])
  return (
    <Button
      size="lg"
      loading={busy}
      onClick={() => {
        setBusy(true)
        enterDemo()
      }}
      className={cn('max-[24rem]:px-3 max-[24rem]:text-sm', className)}
      {...props}
    >
      Look around a sample household
      <ArrowRight className="max-[21rem]:hidden" aria-hidden />
    </Button>
  )
}

/** The first page where nobody can sign in, because no database is behind it. */
export const SampleOnlyScreen = () => <FrontPage />

/** The same place for somebody with an invitation: say it plainly, and offer what there is. */
export function SignInOffScreen() {
  return (
    <Shell>
      <Panel>
        <h1 className="text-ink text-2xl leading-tight">Sign-in is switched off here</h1>
        <p className="text-ink-soft mt-2 text-sm">
          This invitation cannot be opened at this address. The sample household is open to everybody.
        </p>
        <SampleButton variant="primary" className="mt-5 w-full" />
      </Panel>
    </Shell>
  )
}

export function SignInScreen({ next }: { next?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const signIn = (
    <>
      <p className="text-ink-soft text-sm">
        Sign in to get your own private workspace. Shared workspaces are joined by invitation.
      </p>

      <Button
        variant="primary"
        size="lg"
        className="mt-5 w-full"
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
    </>
  )

  // An invitation is a letter to one person: it opens on its own, without the sample.
  if (next) {
    return (
      <Shell>
        <Panel>
          <h1 className="text-ink mb-3 text-3xl leading-[1.1] sm:text-4xl">See where your money flows</h1>
          {signIn}
        </Panel>
      </Shell>
    )
  }
  return (
    <FrontPage
      door={
        <>
          {signIn}
          <SampleButton className="mt-3 w-full" />
        </>
      }
    />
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
