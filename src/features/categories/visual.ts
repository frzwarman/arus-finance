import {
  Banknote,
  Bus,
  CirclePlus,
  Clapperboard,
  Coins,
  Ellipsis,
  GraduationCap,
  HeartPulse,
  Laptop,
  Receipt,
  ShoppingBag,
  Tag,
  Utensils,
  type LucideIcon,
} from 'lucide-react'
import type { PopTone } from '@/components/ui/tile'
import type { CategoryKind } from '@/types/database'

/** The icon names the default categories are seeded with (rpc.sql). */
const SEEDED: Record<string, [LucideIcon, PopTone]> = {
  banknote: [Banknote, 'mint'],
  laptop: [Laptop, 'ocean'],
  'circle-plus': [CirclePlus, 'sun'],
  utensils: [Utensils, 'tangerine'],
  bus: [Bus, 'sky'],
  'shopping-bag': [ShoppingBag, 'bubblegum'],
  receipt: [Receipt, 'grape'],
  'heart-pulse': [HeartPulse, 'coral'],
  'graduation-cap': [GraduationCap, 'ocean'],
  clapperboard: [Clapperboard, 'grape'],
  ellipsis: [Ellipsis, 'slate'],
}

const ROTATION: PopTone[] = ['mint', 'sky', 'sun', 'coral', 'grape', 'bubblegum', 'tangerine', 'ocean']

/** Same name, same tone, on every device: a tiny string hash. */
function hash(text: string): number {
  let h = 0
  for (const ch of text) h = (h * 31 + ch.charCodeAt(0)) | 0
  return Math.abs(h)
}

type CategoryLike = { name: string; kind: CategoryKind; icon: string | null; color: string | null }

/**
 * How a category is drawn: its seeded icon and tone if it has one, otherwise
 * a kind icon and a stable tone from its name. A colour the person picked
 * always wins over the tone.
 */
export function categoryVisual(category: CategoryLike): {
  icon: LucideIcon
  tone: PopTone
  color: string | null
} {
  const seeded = category.icon ? SEEDED[category.icon] : undefined
  return {
    icon: seeded?.[0] ?? (category.kind === 'income' ? Coins : Tag),
    tone: seeded?.[1] ?? ROTATION[hash(category.name) % ROTATION.length]!,
    color: category.color,
  }
}

/** A fill colour for charts: the chosen colour, else the tone's strong colour. */
export function categoryFill(category: CategoryLike): string {
  const visual = categoryVisual(category)
  return visual.color ?? `var(--color-pop-${visual.tone})`
}
