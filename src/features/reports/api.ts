import { useQuery } from '@tanstack/react-query'
import { keepInWorkspace, qk } from '@/app/query'
import { toMoney } from '@/lib/money'
import { supabase } from '@/lib/supabase'

export function useSpendingByCategory(workspaceId: string, from: string, to: string) {
  return useQuery({
    placeholderData: keepInWorkspace(workspaceId),
    queryKey: qk.spending(workspaceId, from, to),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('spending_by_category', {
        p_workspace: workspaceId,
        p_from: from,
        p_to: to,
      })
      if (error) throw error
      return (data ?? []).map((r) => ({
        categoryId: r.category_id,
        name: r.category_name,
        color: r.color,
        total: toMoney(r.total),
      }))
    },
  })
}

export function useMonthlySeries(workspaceId: string, months: number, anchor: string) {
  return useQuery({
    placeholderData: keepInWorkspace(workspaceId),
    queryKey: qk.series(workspaceId, months, anchor),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('monthly_series', {
        p_workspace: workspaceId,
        p_months: months,
        p_anchor: anchor,
      })
      if (error) throw error
      return (data ?? []).map((r) => ({
        month: r.month,
        income: toMoney(r.income),
        expense: toMoney(r.expense),
      }))
    },
  })
}
