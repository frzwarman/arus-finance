import { cn } from '@/lib/utils'

/** Two slow currents across a jade band: arus means "current". */
export function Waves({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 120"
      preserveAspectRatio="none"
      className={cn('pointer-events-none absolute inset-x-0 bottom-0 h-28 w-full', className)}
      aria-hidden
    >
      <path d="M0 70c60-30 110 30 180 0s120-40 220 0v50H0Z" fill="white" opacity="0.07" />
      <path d="M0 92c70-24 130 22 200 0s130-28 200 0v28H0Z" fill="white" opacity="0.09" />
    </svg>
  )
}
