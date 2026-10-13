import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { qk } from '@/app/query'
import { assertUpdated, unwrap } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import type { Category, CategoryKind } from '@/types/database'

export function useCategories(workspaceId: string, opts?: { includeArchived?: boolean }) {
  const includeArchived = opts?.includeArchived ?? false
  return useQuery({
    queryKey: [...qk.categories(workspaceId), { includeArchived }],
    queryFn: async (): Promise<Category[]> => {
      const rows =
        unwrap(
          await supabase
            .from('categories')
            .select('*')
            .eq('workspace_id', workspaceId)
            .order('kind')
            .order('name'),
        ) ?? []
      return includeArchived ? rows : rows.filter((c) => c.archived_at === null)
    },
  })
}

export function useCreateCategory(workspaceId: string, userId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: { name: string; kind: CategoryKind; icon?: string; color?: string | null }) => {
      const { data, error } = await supabase
        .from('categories')
        .insert({ ...input, workspace_id: workspaceId, created_by: userId })
        .select()
        .single()
      if (error) throw error
      return data
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.categories(workspaceId) }),
  })
}

export function useUpdateCategory(workspaceId: string) {
  const client = useQueryClient()
  return useMutation({
    // A category's kind is deliberately not editable: transactions are tied to
    // it by a composite foreign key, so changing it would rewrite history.
    mutationFn: async ({
      id,
      updatedAt,
      ...patch
    }: {
      id: string
      updatedAt: string
      name?: string
      icon?: string
      color?: string | null
      archived_at?: string | null
    }) => {
      const { data, error } = await supabase
        .from('categories')
        .update(patch)
        .eq('id', id)
        .eq('updated_at', updatedAt)
        .select()
      if (error) throw error
      return assertUpdated(data, 'category')
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.ws(workspaceId) }),
  })
}
