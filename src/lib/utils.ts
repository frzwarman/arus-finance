import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * tailwind-merge only knows Tailwind's stock scale, so without this a
 * `rounded-card` passed in by a caller would sit beside a component's
 * `rounded-md` instead of replacing it, and stylesheet order would pick the
 * winner. These are the custom tokens from index.css.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ['card', 'tile', 'control'],
      shadow: ['card', 'float', 'pop'],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
