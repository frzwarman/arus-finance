import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { qk } from '@/app/query'
import { assertUpdated, unwrap } from '@/lib/db'
import { toMoney } from '@/lib/money'
import { supabase } from '@/lib/supabase'
import type { Account, AccountType } from '@/types/database'

export const ACCOUNT_TYPES: { value: AccountType; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'bank', label: 'Bank' },
  { value: 'ewallet', label: 'E-wallet' },
]

export type AccountWithBalance = Account & { balance: number }

export function useAccounts(workspaceId: string, opts?: { includeArchived?: boolean }) {
  const includeArchived = opts?.includeArchived ?? false
  return useQuery({
    queryKey: [...qk.accounts(workspaceId), { includeArchived }],
    queryFn: async (): Promise<AccountWithBalance[]> => {
      // Two small reads instead of an embedded join: the balances view is
      // security_invoker, so it is filtered by the same RLS either way, and a
      // flat select keeps the generated types honest.
      const [accounts, balances] = await Promise.all([
        supabase
          .from('accounts')
          .select('*')
          .eq('workspace_id', workspaceId)
          .order('archived_at', { ascending: true, nullsFirst: true })
          .order('name'),
        supabase.from('account_balances').select('*').eq('workspace_id', workspaceId),
      ])
      const rows = unwrap(accounts) ?? []
      const byId = new Map((unwrap(balances) ?? []).map((b) => [b.account_id, b.balance]))
      return rows
        .filter((a) => includeArchived || a.archived_at === null)
        .map((a) => ({ ...a, balance: toMoney(byId.get(a.id) ?? a.opening_balance) }))
    },
  })
}

export type AccountInput = {
  name: string
  type: AccountType
  opening_balance: number
  opening_date: string
  color?: string | null
}

export function useCreateAccount(workspaceId: string, userId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: AccountInput) => {
      const { data, error } = await supabase
        .from('accounts')
        .insert({ ...input, workspace_id: workspaceId, created_by: userId })
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.ws(workspaceId) }),
  })
}

export function useUpdateAccount(workspaceId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      updatedAt,
      ...patch
    }: Partial<AccountInput> & { id: string; updatedAt: string }) => {
      const { data, error } = await supabase
        .from('accounts')
        .update(patch)
        .eq('id', id)
        .eq('updated_at', updatedAt)
        .select()
      if (error) throw error
      return assertUpdated(data, 'account')
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.ws(workspaceId) }),
  })
}

/**
 * Archiving, not deleting. History stays intact and balances keep adding up;
 * the account simply stops appearing in pickers.
 */
export function useSetAccountArchived(workspaceId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      archived,
      updatedAt,
    }: {
      id: string
      archived: boolean
      updatedAt: string
    }) => {
      const { data, error } = await supabase
        .from('accounts')
        .update({ archived_at: archived ? new Date().toISOString() : null })
        .eq('id', id)
        .eq('updated_at', updatedAt)
        .select()
      if (error) throw error
      return assertUpdated(data, 'account')
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.ws(workspaceId) }),
  })
}
