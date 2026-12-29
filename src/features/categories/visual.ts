import { Coins, Tag, type LucideIcon } from 'lucide-react'
import type { PopTone } from '@/components/ui/tile'
import type { CategoryKind } from '@/types/database'
import { CATEGORY_ICONS } from './icons'

/** The default categories' tones (rpc.sql seeds them with these icons). */
const SEEDED_TONES = new Map<string, PopTone>([
  ['banknote', 'mint'],
  ['laptop', 'ocean'],
  ['circle-plus', 'sun'],
  ['utensils', 'tangerine'],
  ['bus', 'sky'],
  ['shopping-bag', 'bubblegum'],
  ['receipt', 'grape'],
  ['heart-pulse', 'coral'],
  ['graduation-cap', 'ocean'],
  ['clapperboard', 'grape'],
  ['ellipsis', 'slate'],
])

const ROTATION: PopTone[] = ['mint', 'sky', 'sun', 'coral', 'grape', 'bubblegum', 'tangerine', 'ocean']

/** Same name, same tone, on every device: a tiny string hash. */
function hash(text: string): number {
  let h = 0
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0
  return Math.abs(h)
}

export type CategoryLike = { name: string; kind: CategoryKind; icon: string | null; color: string | null }

/**
 * How a category is drawn: its chosen icon (else its kind's), a seeded tone or
 * a stable one from its name, and a colour the person picked, which always
 * wins over the tone.
 */
export function categoryVisual(category: CategoryLike): {
  icon: LucideIcon
  tone: PopTone
  color: string | null
} {
  const key = category.icon ?? ''
  return {
    icon: CATEGORY_ICONS.get(key) ?? (category.kind === 'income' ? Coins : Tag),
    tone: SEEDED_TONES.get(key) ?? ROTATION[hash(category.name) % ROTATION.length]!,
    color: category.color,
  }
}

/** A fill colour for charts: the chosen colour, else the tone's strong colour. */
export function categoryFill(category: CategoryLike): string {
  const visual = categoryVisual(category)
  return visual.color ?? `var(--color-pop-${visual.tone})`
}
