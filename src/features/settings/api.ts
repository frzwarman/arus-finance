import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { qk } from '@/app/query'
import { assertUpdated } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import type { Profile, QuickAddToken } from '@/types/database'

export function useProfile(userId: string) {
  return useQuery({
    queryKey: qk.profile(userId),
    enabled: Boolean(userId),
    queryFn: async (): Promise<Profile | null> => {
      const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle()
      if (error) throw error
      return data
    },
  })
}

/** Only display_name, avatar_url and theme are writable; the grant withholds the rest. */
export function useUpdateProfile(userId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({
      displayName,
      avatarUrl,
      updatedAt,
    }: {
      displayName?: string | null
      avatarUrl?: string | null
      updatedAt: string
    }) => {
      const { data, error } = await supabase
        .from('profiles')
        .update({
          ...(displayName !== undefined ? { display_name: displayName } : {}),
          ...(avatarUrl !== undefined ? { avatar_url: avatarUrl } : {}),
        })
        .eq('id', userId)
        .eq('updated_at', updatedAt)
        .select()
      if (error) throw error
      return assertUpdated(data, 'profile')
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.profile(userId) }),
  })
}

/** The caller's own tokens in this workspace; RLS hides everyone else's. */
export function useQuickAddTokens(workspaceId: string) {
  return useQuery({
    queryKey: qk.quickAddTokens(workspaceId),
    queryFn: async (): Promise<QuickAddToken[]> => {
      const { data, error } = await supabase
        .from('quick_add_tokens')
        .select('id, workspace_id, account_id, created_at, last_used_at')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

/** Returns the raw token once. Reissuing for the same account replaces the old one. */
export function useCreateQuickAddToken(workspaceId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (accountId: string) => {
      const { data, error } = await supabase.rpc('create_quick_add_token', { p_account: accountId })
      if (error) throw error
      return data
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.quickAddTokens(workspaceId) }),
  })
}

export function useRevokeQuickAddToken(workspaceId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('quick_add_tokens').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.quickAddTokens(workspaceId) }),
  })
}
