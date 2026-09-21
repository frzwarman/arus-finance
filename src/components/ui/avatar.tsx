import * as A from '@radix-ui/react-avatar'
import { cn } from '@/lib/utils'

/** Falls back to initials so a member row is never an empty grey circle. */
export function initialsFor(name?: string | null, email?: string | null): string {
  const source = name?.trim() || email?.split('@')[0] || ''
  const letters = source
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
  return letters.toUpperCase() || '?'
}

export function Avatar({
  src,
  name,
  email,
  className,
}: {
  src?: string | null
  name?: string | null
  email?: string | null
  className?: string
}) {
  return (
    <A.Root
      className={cn(
        'bg-accent-soft text-accent-ink grid size-8 shrink-0 place-items-center overflow-hidden rounded-full text-xs font-semibold select-none',
        className,
      )}
    >
      {src ? <A.Image src={src} alt="" className="size-full object-cover" /> : null}
      <A.Fallback className="leading-none">{initialsFor(name, email)}</A.Fallback>
    </A.Root>
  )
}
