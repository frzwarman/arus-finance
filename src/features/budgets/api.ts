import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { qk } from '@/app/query'
import { assertUpdated } from '@/lib/db'
import { addMonths } from '@/lib/dates'
import { toMoney } from '@/lib/money'
import { supabase } from '@/lib/supabase'

export type BudgetRow = {
  budgetId: string
  categoryId: string
  categoryName: string
  color: string | null
  amount: number
  spent: number
  updatedAt: string
}

/**
 * Budget vs actual for one month. Spending is summed in Postgres over expense
 * transactions only -- transfers move money between your own accounts and are
 * never spending.
 */
export function useBudgets(workspaceId: string, month: string) {
  return useQuery({
    queryKey: qk.budgets(workspaceId, month),
    queryFn: async (): Promise<BudgetRow[]> => {
      const { data, error } = await supabase.rpc('budget_progress', {
        p_workspace: workspaceId,
        p_month: month,
      })
      if (error) throw error
      return (data ?? []).map((r) => ({
        budgetId: r.budget_id,
        categoryId: r.category_id,
        categoryName: r.category_name,
        color: r.color,
        amount: toMoney(r.amount),
        spent: toMoney(r.spent),
        updatedAt: r.updated_at,
      }))
    },
  })
}

export function useSetBudget(workspaceId: string, userId: string, month: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({ categoryId, amount }: { categoryId: string; amount: number }) => {
      // One budget per category per month is a unique constraint, so upsert is
      // the whole story: no read-then-write race.
      const { data, error } = await supabase
        .from('budgets')
        .upsert(
          {
            workspace_id: workspaceId,
            category_id: categoryId,
            month,
            amount,
            created_by: userId,
          },
          { onConflict: 'workspace_id,category_id,month' },
        )
        .select()
      if (error) throw error
      return data?.[0]
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.budgets(workspaceId, month) }),
  })
}

export function useUpdateBudget(workspaceId: string, month: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      amount,
      updatedAt,
    }: {
      id: string
      amount: number
      updatedAt: string
    }) => {
      const { data, error } = await supabase
        .from('budgets')
        .update({ amount })
        .eq('id', id)
        .eq('updated_at', updatedAt)
        .select()
      if (error) throw error
      return assertUpdated(data, 'budget')
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.budgets(workspaceId, month) }),
  })
}

export function useDeleteBudget(workspaceId: string, month: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('budgets').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.budgets(workspaceId, month) }),
  })
}

/** Copies last month's budgets in one statement. Existing rows are untouched. */
export function useCopyPreviousBudgets(workspaceId: string, month: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('copy_budgets', {
        p_workspace: workspaceId,
        p_from: addMonths(month, -1),
        p_to: month,
      })
      if (error) throw error
      return data as number
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.budgets(workspaceId, month) }),
  })
}
