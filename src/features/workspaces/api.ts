import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { qk } from '@/app/query'
import { INVITATION_COLUMNS, assertUpdated } from '@/lib/db'
import { supabase } from '@/lib/supabase'
import type { PopTone } from '@/components/ui/tile'
import type { Invitation, MemberRole } from '@/types/database'

export const ROLES: { value: MemberRole; label: string; blurb: string }[] = [
  { value: 'owner', label: 'Owner', blurb: 'Full control, including members and invitations.' },
  { value: 'editor', label: 'Editor', blurb: 'Can add and edit financial records.' },
  { value: 'viewer', label: 'Viewer', blurb: 'Read-only access to everything in the workspace.' },
]

export type Member = {
  userId: string
  role: MemberRole
  email: string
  displayName: string | null
  avatarUrl: string | null
  updatedAt: string
}

export function useMembers(workspaceId: string) {
  return useQuery({
    queryKey: qk.members(workspaceId),
    queryFn: async (): Promise<Member[]> => {
      const { data, error } = await supabase
        .from('workspace_members')
        .select('user_id, role, updated_at, profiles!inner(email, display_name, avatar_url)')
        .eq('workspace_id', workspaceId)
      if (error) throw error
      return (data ?? [])
        .map((row) => {
          const p = row.profiles as unknown as {
            email: string
            display_name: string | null
            avatar_url: string | null
          }
          return {
            userId: row.user_id,
            role: row.role as MemberRole,
            email: p.email,
            displayName: p.display_name,
            avatarUrl: p.avatar_url,
            updatedAt: row.updated_at,
          }
        })
        .sort((a, b) => a.email.localeCompare(b.email))
    },
  })
}

export type Person = { firstName: string; avatarUrl: string | null; tone: PopTone }

const PERSON_TONES: PopTone[] = ['sky', 'coral', 'grape', 'sun', 'ocean', 'bubblegum']

/**
 * Who is who in a workspace, for the faces on its entries. Null while a person
 * is alone in it: then nobody needs telling who wrote what.
 */
export function usePeople(workspaceId: string): Map<string, Person> | null {
  const { data } = useMembers(workspaceId)
  return useMemo(() => {
    if (!data || data.length < 2) return null
    return new Map(
      data.map((m, i) => [
        m.userId,
        {
          firstName: m.displayName?.trim().split(/\s+/)[0] || m.email.split('@')[0]!,
          avatarUrl: m.avatarUrl,
          tone: PERSON_TONES[i % PERSON_TONES.length]!,
        },
      ]),
    )
  }, [data])
}

/** Owner-only; the SELECT policy hides this list from everyone else. */
export function useInvitations(workspaceId: string, enabled: boolean) {
  return useQuery({
    queryKey: qk.invitations(workspaceId),
    enabled,
    queryFn: async (): Promise<Invitation[]> => {
      const { data, error } = await supabase
        .from('invitations')
        .select(INVITATION_COLUMNS)
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false })
      if (error) throw error
      return data ?? []
    },
  })
}

/**
 * The raw token comes back exactly once. Only its SHA-256 is stored, so if the
 * link is lost it must be reissued -- it cannot be recovered.
 */
export function useCreateInvitation(workspaceId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (input: { email: string; role: MemberRole; ttlHours: number }) => {
      const { data, error } = await supabase.rpc('create_invitation', {
        p_workspace: workspaceId,
        p_email: input.email,
        p_role: input.role,
        p_ttl_hours: input.ttlHours,
      })
      if (error) throw error
      return data as { id: string; token: string; email: string }
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.invitations(workspaceId) }),
  })
}

export function useRevokeInvitation(workspaceId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('revoke_invitation', { p_invitation: id })
      if (error) throw error
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.invitations(workspaceId) }),
  })
}

export function useUpdateMemberRole(workspaceId: string) {
  const client = useQueryClient()
  return useMutation({
    // A trigger refuses to demote the last owner, so this cannot lock a
    // workspace out no matter what the browser sends.
    mutationFn: async ({
      userId,
      role,
      updatedAt,
    }: {
      userId: string
      role: MemberRole
      updatedAt: string
    }) => {
      const { data, error } = await supabase
        .from('workspace_members')
        .update({ role })
        .eq('workspace_id', workspaceId)
        .eq('user_id', userId)
        .eq('updated_at', updatedAt)
        .select()
      if (error) throw error
      return assertUpdated(data, 'membership')
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.members(workspaceId) }),
  })
}

/**
 * Removing a member deletes the membership row, which is what every RLS policy
 * is keyed on. Their access is gone at the database, not merely hidden.
 */
export function useRemoveMember(workspaceId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await supabase
        .from('workspace_members')
        .delete()
        .eq('workspace_id', workspaceId)
        .eq('user_id', userId)
      if (error) throw error
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.ws(workspaceId) }),
  })
}

export function useCreateSharedWorkspace(userId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (name: string) => {
      const { data, error } = await supabase.rpc('create_shared_workspace', { p_name: name })
      if (error) throw error
      return data as string
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.workspaces(userId) }),
  })
}

export function useRenameWorkspace(userId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      name,
      updatedAt,
    }: {
      id: string
      name: string
      updatedAt: string
    }) => {
      const { data, error } = await supabase
        .from('workspaces')
        .update({ name })
        .eq('id', id)
        .eq('updated_at', updatedAt)
        .select()
      if (error) throw error
      return assertUpdated(data, 'workspace')
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.workspaces(userId) }),
  })
}
