import { motion, useReducedMotion } from 'motion/react'
import { useId } from 'react'
import { cn } from '@/lib/utils'

/** One wavelength, in viewBox units; each line moves exactly this far per loop. */
const LENGTH = 32

/**
 * A wave line two wavelengths wider than the 64-unit window on each side, so
 * shifting it left by one wavelength lands on an identical picture: the loop
 * never jumps. Built from a quadratic curve and its smooth continuations.
 */
function wave(y: number, amp: number): string {
  let d = `M${-LENGTH} ${y} Q${-LENGTH + LENGTH / 4} ${y - amp} ${-LENGTH / 2} ${y}`
  for (let x = 0; x <= 64 + LENGTH; x += LENGTH / 2) d += ` T${x} ${y}`
  return d
}

/** Back to front: thinner, fainter and slower behind, for a sense of depth. */
const LINES = [
  { d: wave(11, 2.6), width: 2, opacity: 0.35, pace: 2 },
  { d: wave(20, 3.4), width: 2.5, opacity: 0.6, pace: 1.5 },
  { d: wave(29, 4), width: 3, opacity: 1, pace: 1 },
]

/**
 * The Arus mark as moving water: three currents drifting across, faded at
 * the edges. The front line completes a wavelength every `period` seconds and
 * the ones behind it move slower. The only idle motion in the app; still
 * under reduced motion.
 *
 * White on the jade band (`onBand`), jade on the page surface otherwise.
 */
export function WaveMark({
  className,
  period = 3,
  onBand = false,
}: {
  className?: string
  /** Seconds per wavelength for the front line. */
  period?: number
  onBand?: boolean
}) {
  const still = useReducedMotion()
  // One fade per instance; useId's punctuation is not valid inside url(#).
  const id = useId().replace(/[^a-z0-9]/gi, '')

  return (
    <svg
      viewBox="0 0 64 40"
      aria-hidden
      className={cn('h-auto shrink-0 overflow-visible', onBand ? 'text-white' : 'text-accent-strong', className)}
    >
      <defs>
        <linearGradient id={`fade-${id}`} x1="0" x2="1">
          <stop offset="0" stopColor="white" stopOpacity="0" />
          <stop offset="0.22" stopColor="white" />
          <stop offset="0.78" stopColor="white" />
          <stop offset="1" stopColor="white" stopOpacity="0" />
        </linearGradient>
        <mask id={`mask-${id}`}>
          <rect width="64" height="40" fill={`url(#fade-${id})`} />
        </mask>
      </defs>
      <g mask={`url(#mask-${id})`} fill="none" stroke="currentColor" strokeLinecap="round">
        {LINES.map((line) => (
          <motion.path
            key={line.d}
            d={line.d}
            strokeWidth={line.width}
            strokeOpacity={line.opacity}
            animate={still ? undefined : { x: [0, -LENGTH] }}
            transition={{ duration: period * line.pace, ease: 'linear', repeat: Infinity }}
          />
        ))}
      </g>
    </svg>
  )
}
