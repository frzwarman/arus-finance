import { Flame } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect } from 'react'
import { IconTile } from './ui/tile'

const COLOURS = [
  'var(--color-pop-mint)',
  'var(--color-pop-sun)',
  'var(--color-pop-coral)',
  'var(--color-pop-grape)',
  'var(--color-pop-sky)',
  'var(--color-pop-bubblegum)',
  'var(--color-pop-tangerine)',
]

export type CelebrationMessage = { title: string; body: string }

/**
 * A rare moment (day one of a streak, a milestone): a burst of confetti and
 * a flame with the news. Rare is the point; anything more frequent would be
 * noise. Under reduced motion the confetti is skipped and the card fades.
 */
export function Celebration({
  message,
  onDone,
}: {
  message: CelebrationMessage | null
  onDone: () => void
}) {
  const reduce = useReducedMotion()

  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(onDone, 3600)
    return () => window.clearTimeout(timer)
  }, [message, onDone])

  return (
    <>
      {/* Always mounted, so the text arriving is what screen readers announce;
          the card below is the same news, drawn. */}
      <p role="status" aria-live="polite" className="sr-only">
        {message ? `${message.title}. ${message.body}` : ''}
      </p>
      <AnimatePresence>
        {message ? (
          <div key={message.title} className="pointer-events-none fixed inset-0 z-[60]" aria-hidden>
            {reduce ? null : <Confetti />}
            <motion.button
              type="button"
              tabIndex={-1}
              onClick={onDone}
              className="panel-float pointer-events-auto absolute inset-x-4 top-[calc(var(--bar)+1rem)] mx-auto flex max-w-sm items-center gap-3 rounded-card border p-4 text-left"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: -24, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: reduce ? 0 : -12, transition: { duration: 0.18 } }}
              transition={{ type: 'spring', duration: 0.5, bounce: 0.35 }}
            >
              <IconTile icon={Flame} tone="tangerine" size="lg" />
              <span className="min-w-0">
                <span className="text-ink block text-base font-extrabold">{message.title}</span>
                <span className="text-ink-soft block text-sm">{message.body}</span>
              </span>
            </motion.button>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  )
}

/** A pure, repeatable stand-in for Math.random: the classic shader hash. */
function scatter(i: number, salt: number): number {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453
  return x - Math.floor(x)
}

// Computed once: render stays pure and every burst looks the same.
const PIECES = Array.from({ length: 30 }, (_, i) => ({
  id: i,
  colour: COLOURS[i % COLOURS.length]!,
  round: i % 3 === 0,
  dx: (scatter(i, 1) - 0.5) * 340,
  rise: 60 + scatter(i, 2) * 120,
  fall: 380 + scatter(i, 3) * 260,
  spin: (scatter(i, 4) > 0.5 ? 1 : -1) * (360 + scatter(i, 5) * 360),
  duration: 1.5 + scatter(i, 6) * 0.7,
  delay: scatter(i, 7) * 0.12,
}))

function Confetti() {
  const pieces = PIECES
  return (
    <div className="absolute inset-x-0 top-24 flex justify-center" aria-hidden>
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          className={p.round ? 'absolute size-2 rounded-full' : 'absolute h-3 w-1.5 rounded-[2px]'}
          style={{ background: p.colour }}
          initial={{ x: 0, y: 0, rotate: 0, opacity: 1 }}
          animate={{
            x: [0, p.dx * 0.6, p.dx],
            y: [0, -p.rise, p.fall],
            rotate: p.spin,
            opacity: [1, 1, 0],
          }}
          transition={{ duration: p.duration, delay: p.delay, ease: 'easeOut', times: [0, 0.22, 1] }}
        />
      ))}
    </div>
  )
}
