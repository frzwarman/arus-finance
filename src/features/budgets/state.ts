export type BudgetState = 'ok' | 'close' | 'over'

/**
 * Where a budget stands, from the exact amounts. Never from the rounded
 * percentage: that once called 99.5% "over" and printed "Over by -Rp 5.000".
 */
export function budgetState(spent: number, limit: number): BudgetState {
  if (spent > limit) return 'over'
  if (limit > 0 && spent >= limit * 0.8) return 'close'
  return 'ok'
}
