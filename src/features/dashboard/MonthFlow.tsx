import { Link } from '@tanstack/react-router'
import { ChevronRight } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { RunningMoney } from '@/components/money'
import { categoryVisual, type CategoryLike } from '@/features/categories/visual'
import { percentOf } from '@/lib/money'
import { cn } from '@/lib/utils'
import { RISE, across, currentsOf, fall, lanesOf, water, type Current, type Spend } from './flow'

/**
 * The month as water: everything that came in is one current, and it parts
 * into the places it went. What is left over runs on as "Kept". The words
 * carry all of it; the picture is for the eye. Another month, or a new entry,
 * and the same water swells and shrinks to its new measure.
 *
 * It fills the height it is given, so its box never changes size.
 */
export function MonthFlow({
  income,
  spending,
  categories,
  full,
  links = false,
  still = false,
  wide = false,
  className,
}: {
  income: number
  spending: Spend[]
  categories: Map<string, CategoryLike>
  /** The amount that fills the source; the month's own without it. */
  full?: number
  /** Each row leads to its transactions of the month. */
  links?: boolean
  /** The light on the water stops. */
  still?: boolean
  /** From `lg` the river crosses the page instead of falling. */
  wide?: boolean
  className?: string
}) {
  const [lit, setLit] = useState<string | null>(null)
  const { source, lanes } = lanesOf(income, spending, 4)
  if (source === 0) return null

  const currents = currentsOf(lanes.map((lane) => lane.total), full)
  const colours = lanes.map((lane) => {
    if (lane.key === 'kept') return 'var(--jade)'
    const category = categories.get(lane.key)
    if (!category) return 'var(--rest)'
    const { color, tone } = categoryVisual(category)
    return color ?? `oklch(from var(--color-pop-${tone}) var(--deep) calc(c * var(--rich)) h)`
  })
  /** The pointer or the focus on a lane brings it out, on the water and on its words alike. */
  const light = (key: string) => ({
    onPointerEnter: () => setLit(key),
    onPointerLeave: () => setLit(null),
    onFocus: () => setLit(key),
    onBlur: () => setLit(null),
  })
  const river = {
    still,
    currents: currents.map((c, i) => {
      const { key } = lanes[i]!
      return { ...c, key, colour: colours[i]!, dim: lit !== null && lit !== key, on: light(key) }
    }),
  }

  return (
    <div className={cn('month-flow grid grid-cols-[46%_1fr]', wide && 'month-flow-wide', className)}>
      <div className="relative" aria-hidden>
        <River {...river} className={cn(wide && 'lg:hidden')} />
        {wide ? <River {...river} wide className="hidden lg:block" /> : null}
      </div>
      <ul className="month-flow-rows relative min-w-0">
        {lanes.map((lane, i) => {
          const c = currents[i]!
          const words = (
            <>
              <span className="min-w-0">
                <span className={cn('text-ink block truncate text-sm leading-tight font-bold', wide && 'lg:text-[clamp(1rem,1.15vw,1.375rem)]')}>{lane.name}</span>
                <RunningMoney value={lane.total} className={cn('text-ink block text-[0.9375rem] leading-tight font-extrabold', wide && 'lg:text-[clamp(1.375rem,1.55vw,2rem)] lg:tracking-[-0.02em]')} />
              </span>
              <span className={cn('text-ink-soft tnum ml-auto text-[0.8125rem] font-semibold', wide && 'lg:text-[clamp(0.875rem,1vw,1.125rem)]')}>{percentOf(lane.total, source)}%</span>
            </>
          )
          const row = 'flex min-h-11 min-w-0 items-center gap-2 pl-3'
          return (
            <li key={lane.key} {...light(lane.key)} className="month-flow-row" style={{ '--i': i, '--mid': `${(c.to + c.thick / 2).toFixed(2)}cqh` } as CSSProperties}>
              {links && lane.key !== 'kept' ? (
                <Link to="/transactions" search={lane.key === 'rest' ? {} : { category: lane.key }} className={cn(row, 'rounded-tile focus-visible:outline-offset-0 lg:min-h-9')}>
                  {words}
                  <ChevronRight className="text-ink-faint -ml-1 size-3.5 shrink-0" aria-hidden />
                </Link>
              ) : (
                <div className={cn(row, links && 'pr-4.5', wide && 'lg:pl-5')}>{words}</div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const STOPS = 12
/** Four sheets of light, each with its own pace, so the river never blinks as one. */
const PACES = [7, 9.5, 8.2, 11]
/** Threads of light in each lane. Fixed numbers, so that they can follow it from month to month. */
const THREADS = [6, 6, 4, 3, 6, 10]
/** No two neighbours alike, the same on every visit. */
const uneven = (i: number) => Math.abs(Math.sin(i * 2.4 + 0.6))

type Lane = Current & { key: string; colour: string; dim: boolean; on: object }

function River({ currents, still, wide = false, className }: { currents: Lane[]; still: boolean; wide?: boolean; className?: string }) {
  const course = wide ? across : fall
  // The colours keep the places they had at first: a gradient cannot flow into another one.
  const [first] = useState(currents)
  const threads = currents.flatMap((c, lane) => {
    const count = THREADS[lane] ?? 4
    return Array.from({ length: count }, (_, i): [Current, number, number] => {
      // As fine in a flood as in a trickle, but never more than a twenty-fifth of its current.
      const half = Math.min(0.02, (0.1 + 0.12 * uneven(lane * 7 + i)) / c.thick)
      return [c, (i + 0.5) / count - half, (i + 0.5) / count + half]
    })
  })

  return (
    <div className={cn('river absolute inset-0', wide && 'river-wide', className)} style={wide ? { top: `-${RISE}%` } : undefined} data-still={still || undefined}>
      {currents.map((c, i) => (
        <div
          key={c.key}
          {...c.on}
          className="river-current"
          data-dim={c.dim || undefined}
          style={{
            // A hair wider than it is, so that no gap shows between two currents and a very small one stays in sight.
            clipPath: water(course, [[{ from: c.from - HAIR, to: c.to - HAIR, thick: c.thick + 2 * HAIR }, 0, 1]]),
            background: gradient(c.colour, first[i] ?? c, wide),
          }}
        />
      ))}
      <div className="river-threads opacity-7" style={{ clipPath: water(course, currents.map((c) => [c, 0.1, 0.42])) }} />
      <div className="river-threads opacity-13" style={{ clipPath: water(course, threads) }} />
      {PACES.map((pace, sheet) => (
        <div key={pace} className="river-light" style={{ '--pace': `${pace}s`, '--ahead': `${sheet * -2.3}s` } as CSSProperties}>
          <div>
            <div className="river-threads opacity-85" style={{ clipPath: water(course, threads.filter((_, n) => (n * 3) % 4 === sheet)) }} />
          </div>
        </div>
      ))}
    </div>
  )
}

const HAIR = 0.12

/** Out of the band's green, through jade, into the lane's own colour. */
function gradient(colour: string, c: Current, wide: boolean) {
  const stops = (from: number, to: number) =>
    Array.from({ length: STOPS + 1 }, (_, s) => `${blend(colour, s / STOPS)} ${(from + (s / STOPS) * (to - from)).toFixed(1)}%`).join()
  if (wide) return `linear-gradient(90deg in srgb, var(--color-band-from), var(--color-band-to) 14%, ${stops(32, 88)})`
  // The first current to bend off falls a short way only, so it turns sooner.
  const spring = 44 - 0.44 * c.to
  const reach = 50 + (c.to + c.thick) / 2 - spring
  return `linear-gradient(to bottom right in srgb, var(--color-band-to), ${stops(spring + (0.08 + c.to * 0.003) * reach, spring + (0.64 + c.to * 0.003) * reach)})`
}

/**
 * From jade to the lane's own colour around the hue circle, so there is no
 * grey on the way. Part of the straight line is mixed in: it calms the teals
 * in between, which no screen can show as strong as the two ends.
 */
function blend(colour: string, step: number) {
  const at = step * step * (3 - 2 * step)
  const mix = (space: string) => `color-mix(in ${space}, var(--jade), ${colour} ${(at * 100).toFixed(1)}%)`
  // Pink is as near by yellow as by blue. The river goes by blue.
  const pink = colour.includes('bubblegum')
  const path = `color-mix(in oklab, ${mix(pink ? 'oklch increasing hue' : 'oklch')}, ${mix('oklab')} ${pink ? 25 : 45}%)`
  // Those teals have less than no red. A screen cuts that off at zero, and where
  // red comes back you would see an edge across the river. This rounds that
  // corner, and leaves both ends as they are.
  return `color(from ${path} srgb calc((r + sqrt(r * r + ${(0.16 * at * (1 - at)).toFixed(4)})) / 2) g b)`
}
