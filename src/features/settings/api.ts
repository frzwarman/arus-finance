import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { qk } from '@/app/query'
import { assertUpdated } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import type { Profile } from '@/types/database'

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
