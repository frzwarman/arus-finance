import { Landmark, Smartphone, Wallet, type LucideIcon } from 'lucide-react'
import type { PopTone } from '@/components/ui/tile'
import type { AccountType } from '@/types/database'

/**
 * Each kind of account has its own colour and icon, like the cards in a
 * wallet app: the Accounts page and the add sheet's account chips both read
 * from here. Class names are written out in full so Tailwind can find them.
 */
export const ACCOUNT_LOOK: Record<
  AccountType,
  { label: string; icon: LucideIcon; tone: PopTone; card: string; blob: string }
> = {
  bank: { label: 'Bank account', icon: Landmark, tone: 'ocean', card: 'bg-pop-ocean-soft', blob: 'bg-pop-ocean' },
  ewallet: { label: 'E-wallet', icon: Smartphone, tone: 'grape', card: 'bg-pop-grape-soft', blob: 'bg-pop-grape' },
  cash: { label: 'Cash', icon: Wallet, tone: 'sun', card: 'bg-pop-sun-soft', blob: 'bg-pop-sun' },
}
