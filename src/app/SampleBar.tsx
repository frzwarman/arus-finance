import { ArrowRight, ChevronDown } from 'lucide-react'
import { Menu, MenuContent, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuTrigger } from '@/components/ui/menu'
import { PEOPLE } from '@/demo/people'
import { useSession } from '@/features/auth/session'
import { ROLES } from '@/features/workspaces/api'
import { leaveDemo } from '@/lib/demo'
import { isConfigured, supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

/** The pill is what you see; the button around it is a full 44px to hit. */
const TARGET = 'pressable group flex h-11 shrink-0 items-center focus-visible:outline-none'
const PILL =
  'flex h-8 items-center gap-1 rounded-full px-3 group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-accent max-[24rem]:px-2'
const ON = 'bg-surface text-ink dark:bg-ink dark:text-surface'

/**
 * On every screen of the sample household. Changing the person is a real
 * sign-in as far as the app knows, so what each role may do is the app's own
 * answer, not a costume.
 */
export default function SampleBar() {
  const { userId } = useSession()
  const me = PEOPLE.find((p) => p.id === userId) ?? PEOPLE[0]!
  const lookAs = (id: string) => void import('@/demo/backend').then((b) => supabase.auth.setSession(b.tokens(id)))

  return (
    <aside
      aria-label="Sample household"
      className="bg-ink text-surface dark:bg-surface-sunken dark:text-ink sticky top-0 z-40 flex h-(--bar) items-center gap-2 px-3 text-xs font-semibold max-[24rem]:gap-1.5 max-[24rem]:px-2 sm:px-6"
    >
      <p className="min-w-0 flex-1 leading-tight">
        <strong className="block font-extrabold md:mr-1 md:inline">Sample household</strong>{' '}
        <span className="hidden opacity-80 lg:inline">Change anything you like.</span> <span className="opacity-80 max-[22rem]:hidden">A reload starts over.</span>
      </p>

      <div role="group" aria-label="Look around as" className="hidden items-center md:flex">
        <span className="mr-1.5 opacity-80">You are</span>
        {PEOPLE.map((p) => (
          <button key={p.id} type="button" aria-pressed={p === me} onClick={() => lookAs(p.id)} className={TARGET}>
            <span className={cn(PILL, p === me ? ON : 'opacity-80 hover:opacity-100')}>
              {p.firstName}, {p.role}
            </span>
          </button>
        ))}
      </div>

      <Menu>
        <MenuTrigger className={cn(TARGET, 'md:hidden')}>
          <span className="sr-only">You are </span>
          <span className={cn(PILL, ON)}>
            {me.firstName}, {me.role}
            <ChevronDown className="size-3.5" aria-hidden />
          </span>
        </MenuTrigger>
        <MenuContent align="end" className="max-w-72">
          <MenuLabel>Look around as</MenuLabel>
          <MenuRadioGroup value={me.id} onValueChange={lookAs}>
            {PEOPLE.map((p) => (
              <MenuRadioItem key={p.id} value={p.id}>
                <span>
                  <span className="block font-bold">
                    {p.firstName}, {p.role}
                  </span>
                  <span className="text-ink-soft block text-xs">{ROLES.find((r) => r.value === p.role)?.blurb}</span>
                </span>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuContent>
      </Menu>

      {isConfigured ? (
        <button type="button" onClick={leaveDemo} className={TARGET}>
          <span className={cn(PILL, 'bg-(--color-accent) font-extrabold text-black')}>
            Use it for real <ArrowRight className="size-3.5 max-sm:hidden" aria-hidden />
          </span>
        </button>
      ) : null}
    </aside>
  )
}
