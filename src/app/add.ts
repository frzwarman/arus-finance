import { createContext, use } from 'react'
import type { TransactionType } from '@/types/database'

/**
 * Opens the shell's "Add transaction" sheet from anywhere inside it, optionally
 * pre-set to a type (the Home quick actions). Null outside the shell, and for
 * people who can only view the workspace.
 */
export const AddContext = createContext<((type?: TransactionType) => void) | null>(null)

export function useAddTransaction() {
  return use(AddContext)
}
