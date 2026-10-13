import type { LucideIcon } from 'lucide-react'
import type { CSSProperties } from 'react'
import { cn } from '@/lib/utils'

export type PopTone =
  | 'mint'
  | 'sky'
  | 'sun'
  | 'coral'
  | 'grape'
  | 'bubblegum'
  | 'tangerine'
  | 'ocean'
  | 'slate'

const TONES: Record<PopTone, string> = {
  mint: 'bg-pop-mint-soft text-pop-mint',
  sky: 'bg-pop-sky-soft text-pop-sky',
  sun: 'bg-pop-sun-soft text-pop-sun',
  coral: 'bg-pop-coral-soft text-pop-coral',
  grape: 'bg-pop-grape-soft text-pop-grape',
  bubblegum: 'bg-pop-bubblegum-soft text-pop-bubblegum',
  tangerine: 'bg-pop-tangerine-soft text-pop-tangerine',
  ocean: 'bg-pop-ocean-soft text-pop-ocean',
  slate: 'bg-pop-slate-soft text-pop-slate',
}

const SIZES = {
  sm: 'size-9 rounded-xl [&_svg]:size-[1.125rem]',
  md: 'size-11 rounded-tile [&_svg]:size-5',
  lg: 'size-14 rounded-[1.125rem] [&_svg]:size-6',
}

/**
 * A rounded colour tile with an icon: the "service" look of the app. Either a
 * pop tone, or a stored hex colour (categories keep whatever colour they were
 * given), which is tinted for the background and lifted in dark mode so it
 * never sinks into the surface.
 */
export function IconTile({
  icon: Icon,
  tone = 'mint',
  color,
  size = 'md',
  className,
}: {
  icon: LucideIcon
  tone?: PopTone
  color?: string | null
  size?: keyof typeof SIZES
  className?: string
}) {
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center',
        SIZES[size],
        color
          ? 'bg-[color-mix(in_oklab,var(--tile)_16%,var(--color-surface-raised))] text-(--tile) ' +
              'dark:text-[color-mix(in_oklab,var(--tile)_62%,white)]'
          : TONES[tone],
        className,
      )}
      style={color ? ({ '--tile': color } as CSSProperties) : undefined}
      aria-hidden
    >
      <Icon strokeWidth={2.2} />
    </span>
  )
}
