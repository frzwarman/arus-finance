import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { keepInWorkspace, qk } from '@/app/query'
import { addDays, todayInJakarta } from '@/lib/dates'
import { assertUpdated } from '@/lib/db'
import { toMoney } from '@/lib/money'
import { supabase } from '@/lib/supabase'
import type { AuditEvent, Transaction, TransactionType } from '@/types/database'

export type SortKey = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'

export const SORTS: { value: SortKey; label: string }[] = [
  { value: 'date_desc', label: 'Newest first' },
  { value: 'date_asc', label: 'Oldest first' },
  { value: 'amount_desc', label: 'Largest amount' },
  { value: 'amount_asc', label: 'Smallest amount' },
]

export type TxFilters = {
  from: string
  to: string
  type: TransactionType | null
  accountId: string | null
  categoryId: string | null
  search: string
  sort: SortKey
}

export const PAGE_SIZE = 25

function applyFilters<T extends ReturnType<typeof baseSelect>>(query: T, f: TxFilters) {
  let q = query.gte('occurred_on', f.from).lte('occurred_on', f.to)
  if (f.type) q = q.eq('type', f.type)
  if (f.accountId) {
    // An account is "involved" if it is either side of a transfer.
    q = q.or(`account_id.eq.${f.accountId},transfer_account_id.eq.${f.accountId}`)
  }
  if (f.categoryId) q = q.eq('category_id', f.categoryId)
  const search = f.search.trim()
  if (search) {
    // Escape PostgREST's or() separators so a comma or paren in the search box
    // cannot change the shape of the filter.
    const safe = search.replace(/[(),*]/g, ' ').trim()
    if (safe) q = q.or(`payee.ilike.*${safe}*,note.ilike.*${safe}*`)
  }
  return q
}

function baseSelect(workspaceId: string, count?: 'exact') {
  return supabase
    .from('transactions')
    .select('*', count ? { count } : undefined)
    .eq('workspace_id', workspaceId)
}

function order<T extends ReturnType<typeof baseSelect>>(query: T, sort: SortKey) {
  switch (sort) {
    case 'date_asc':
      return query.order('occurred_on', { ascending: true }).order('created_at', { ascending: true })
    case 'amount_desc':
      return query.order('amount', { ascending: false }).order('occurred_on', { ascending: false })
    case 'amount_asc':
      return query.order('amount', { ascending: true }).order('occurred_on', { ascending: false })
    default:
      return query
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false })
  }
}

export function useTransactions(workspaceId: string, filters: TxFilters, page: number) {
  return useQuery({
    queryKey: qk.transactions(workspaceId, { ...filters, page }),
    queryFn: async () => {
      const from = page * PAGE_SIZE
      const { data, error, count } = await order(
        applyFilters(baseSelect(workspaceId, 'exact'), filters),
        filters.sort,
      ).range(from, from + PAGE_SIZE - 1)
      if (error) throw error
      return { rows: (data ?? []) as Transaction[], total: count ?? 0 }
    },
    placeholderData: keepInWorkspace(workspaceId),
  })
}

/**
 * Summary figures for the *whole* filtered set, not just the visible page.
 * Computed in Postgres and returned as text so no aggregate is ever rounded
 * by JSON float parsing.
 */
export function useTransactionTotals(workspaceId: string, filters: TxFilters) {
  return useQuery({
    placeholderData: keepInWorkspace(workspaceId),
    queryKey: qk.totals(workspaceId, filters),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('report_totals', {
        p_workspace: workspaceId,
        p_from: filters.from,
        p_to: filters.to,
        p_type: filters.type,
        p_account: filters.accountId,
        p_category: filters.categoryId,
        p_search: filters.search.trim() || null,
      })
      if (error) throw error
      const row = data?.[0]
      return {
        income: toMoney(row?.income ?? '0'),
        expense: toMoney(row?.expense ?? '0'),
        net: toMoney(row?.net ?? '0'),
        count: Number(row?.txn_count ?? 0),
      }
    },
  })
}

/** Every matching row, for CSV export. Paged through so nothing is truncated. */
export async function fetchAllTransactions(
  workspaceId: string,
  filters: TxFilters,
): Promise<Transaction[]> {
  const CHUNK = 1000
  const all: Transaction[] = []
  for (let start = 0; ; start += CHUNK) {
    const { data, error } = await order(
      applyFilters(baseSelect(workspaceId), filters),
      filters.sort,
    ).range(start, start + CHUNK - 1)
    if (error) throw error
    const rows = (data ?? []) as Transaction[]
    all.push(...rows)
    if (rows.length < CHUNK) return all
  }
}

export type TransactionInput = {
  type: TransactionType
  amount: number
  occurred_on: string
  account_id: string
  transfer_account_id: string | null
  category_id: string | null
  payee: string | null
  note: string | null
}

export function useCreateTransaction(workspaceId: string, userId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({
      input,
      clientRequestId,
    }: {
      input: TransactionInput
      clientRequestId: string
    }) => {
      // client_request_id is unique per workspace, so a double-click or a
      // retried request collapses onto the same row instead of duplicating.
      // upsert + ignoreDuplicates makes the retry a no-op rather than an error.
      const { error } = await supabase.from('transactions').upsert(
        {
          ...input,
          workspace_id: workspaceId,
          created_by: userId,
          client_request_id: clientRequestId,
        },
        { onConflict: 'workspace_id,client_request_id', ignoreDuplicates: true },
      )
      if (error) throw error

      const { data, error: readError } = await supabase
        .from('transactions')
        .select('*')
        .eq('workspace_id', workspaceId)
        .eq('client_request_id', clientRequestId)
        .single()
      if (readError) throw readError
      return data as Transaction
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.ws(workspaceId) }),
  })
}

export function useUpdateTransaction(workspaceId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async ({
      id,
      updatedAt,
      input,
    }: {
      id: string
      updatedAt: string
      input: TransactionInput
    }) => {
      const { data, error } = await supabase
        .from('transactions')
        .update(input)
        .eq('id', id)
        .eq('updated_at', updatedAt)
        .select()
      if (error) throw error
      return assertUpdated(data, 'transaction')
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.ws(workspaceId) }),
  })
}

export function useDeleteTransaction(workspaceId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('transactions').delete().eq('id', id)
      if (error) throw error
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: qk.ws(workspaceId) }),
  })
}

/** The append-only trail for one record. Written by a trigger, never by us. */
export function useAuditTrail(workspaceId: string, entityId: string | null) {
  return useQuery({
    queryKey: qk.audit(workspaceId, entityId ?? 'none'),
    enabled: Boolean(entityId),
    queryFn: async (): Promise<AuditEvent[]> => {
      const { data, error } = await supabase
        .from('audit_events')
        .select('*')
        .eq('workspace_id', workspaceId)
        .eq('entity_id', entityId as string)
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw error
      return data ?? []
    },
  })
}

/** How far back the streak looks; longer streaks show as "120+". */
export const STREAK_WINDOW_DAYS = 120

/**
 * The dates with at least one transaction in the streak window: the raw
 * material for the logging streak. Lives under the workspace key, so adding
 * or deleting a transaction refreshes it with everything else. PostgREST
 * caps a response at 1000 rows, so a busy workspace is read in pages rather
 * than silently losing its oldest days.
 */
export function useLoggingDays(workspaceId: string) {
  const since = addDays(todayInJakarta(), -STREAK_WINDOW_DAYS)
  return useQuery({
    queryKey: [...qk.ws(workspaceId), 'loggingDays', since],
    enabled: Boolean(workspaceId),
    queryFn: async (): Promise<string[]> => {
      const days = new Set<string>()
      for (let from = 0; ; from += PAGE_ROWS) {
        const { data, error } = await supabase
          .from('transactions')
          .select('occurred_on')
          .eq('workspace_id', workspaceId)
          .gte('occurred_on', since)
          .order('occurred_on', { ascending: false })
          .order('id')
          .range(from, from + PAGE_ROWS - 1)
        if (error) throw error
        for (const row of data ?? []) days.add(row.occurred_on)
        if (!data || data.length < PAGE_ROWS) break
      }
      return [...days]
    },
  })
}

const PAGE_ROWS = 1000
