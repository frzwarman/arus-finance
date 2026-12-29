/**
 * The sample household has to answer every request the app can send. So these
 * tests run the app's own hooks, through supabase-js, against src/demo: a new
 * query shape the sample does not know fails here, not in front of a visitor.
 */
import { QueryClient, QueryClientProvider, type UseMutationResult, type UseQueryResult } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as accounts from '@/features/accounts/api'
import * as budgets from '@/features/budgets/api'
import * as categories from '@/features/categories/api'
import * as reports from '@/features/reports/api'
import * as settings from '@/features/settings/api'
import * as transactions from '@/features/transactions/api'
import { loggingStreak } from '@/features/transactions/streak'
import * as workspaces from '@/features/workspaces/api'
import { tokens } from '@/demo/backend'
import { household } from '@/demo/household'
import { BUDI, RATNA, RINA } from '@/demo/people'
import { addDays, isoMonth, monthRange } from '@/lib/dates'
import { HOME, SAMPLE_YEAR } from '@/lib/demo'
import { ConflictError, messageFor } from '@/lib/errors'
import { supabase } from '@/lib/supabase'

// Both are read once, when the modules above load: this tab is a sample, on this day.
vi.hoisted(() => {
  history.replaceState(null, '', '/demo')
  vi.setSystemTime(new Date('2026-12-24T05:00:00Z'))
})
vi.stubGlobal('fetch', () => Promise.reject(new Error('The sample must not use the network')))

const DECEMBER: transactions.TxFilters = {
  from: '2026-12-01', to: '2026-12-31', type: null, accountId: null, categoryId: null, search: '', sort: 'date_desc',
}

function run<T>(hook: () => T) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return renderHook(hook, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> }).result
}
async function read<T>(hook: () => UseQueryResult<T>): Promise<T> {
  const result = run(hook)
  await waitFor(() => expect(result.current.isPending).toBe(false))
  if (result.current.error) throw result.current.error
  return result.current.data as T
}
async function write<I, O>(hook: () => UseMutationResult<O, Error, I>, input: NoInfer<I>): Promise<O> {
  const result = run(hook)
  return await act(() => result.current.mutateAsync(input))
}
/** What the person on the other side of the screen would be told. */
const refusal = (attempt: PromiseLike<unknown>) => attempt.then(() => 'it was allowed', (error: unknown) => messageFor(error))
const lookAs = (id: string) => act(() => supabase.auth.setSession(tokens(id)))

const sum = <T,>(rows: T[], of: (row: T) => number) => rows.reduce((s, row) => s + of(row), 0)
const named = async (name: string) => (await read(() => accounts.useAccounts(HOME))).find((a) => a.name === name)!
const category = async (name: string) => (await read(() => categories.useCategories(HOME))).find((c) => c.name === name)!
const december = () => read(() => transactions.useTransactionTotals(HOME, DECEMBER))

beforeEach(async () => {
  await lookAs(RINA)
})

describe('reading the sample', () => {
  it('is the year the first page draws, month by month', async () => {
    for (const [i, drawn] of SAMPLE_YEAR.entries()) {
      const month = monthRange(isoMonth(2026, i + 1))
      const { income, expense } = await read(() => transactions.useTransactionTotals(HOME, { ...DECEMBER, ...month }))
      const spending = await read(() => reports.useSpendingByCategory(HOME, month.from, month.to))
      const named = ['Bills', 'Transport', 'Groceries', 'Education'].map((name) => spending.find((s) => s.name === name)!.total)
      expect([income, ...named, expense - sum(named, Number)], month.from).toEqual(drawn)
    }
  })

  it('never shows an account below zero, whatever the day', () => {
    for (let day = '2026-12-24', i = 0; i < 400; i++, day = addDays(day, 1)) {
      const { accounts, transactions } = household(day)
      const held = new Map(accounts.map((a) => [a.id, Number(a.opening_balance)]))
      const move = (id: string | null, amount: number) => void (id && held.set(id, held.get(id)! + amount))
      for (const t of transactions) {
        move(t.account_id, t.type === 'income' ? t.amount : -t.amount)
        move(t.transfer_account_id, t.amount)
      }
      for (const a of accounts) expect(held.get(a.id), `${a.name} on ${day}`).toBeGreaterThan(0)
    }
  })

  it('gives the same rows to the list, the totals and the export, whatever is filtered', async () => {
    const bca = await named('BCA')
    const food = await category('Food')
    const filters: Partial<transactions.TxFilters>[] = [
      {}, { type: 'expense' }, { type: 'transfer' }, { accountId: bca.id }, { categoryId: food.id }, { search: 'kopi' },
      { search: 'market), (x' }, { type: 'expense', accountId: bca.id, search: 'electricity' }, { search: 'nothing like it' },
    ]
    for (const some of filters) {
      const filter = { ...DECEMBER, ...some }
      const all = await transactions.fetchAllTransactions(HOME, filter)
      const list = await read(() => transactions.useTransactions(HOME, filter, 0))
      const totals = await read(() => transactions.useTransactionTotals(HOME, filter))
      expect(list.total, JSON.stringify(some)).toBe(all.length)
      expect(list.rows).toEqual(all.slice(0, transactions.PAGE_SIZE))
      expect(totals.count).toBe(all.length)
      expect(totals.income).toBe(sum(all, (t) => (t.type === 'income' ? t.amount : 0)))
      expect(totals.expense).toBe(sum(all, (t) => (t.type === 'expense' ? t.amount : 0)))
    }
  })

  it('sorts all four ways, and turns the page', async () => {
    const by = async (sort: transactions.SortKey) => transactions.fetchAllTransactions(HOME, { ...DECEMBER, sort })
    const days = (await by('date_desc')).map((t) => t.occurred_on)
    expect(days).toEqual([...days].sort().reverse())
    expect((await by('date_asc')).map((t) => t.occurred_on)).toEqual([...days].sort())
    const amounts = (await by('amount_asc')).map((t) => t.amount)
    expect(amounts).toEqual([...amounts].sort((a, b) => a - b))
    expect((await by('amount_desc')).map((t) => t.amount)).toEqual([...amounts].reverse())

    const second = await read(() => transactions.useTransactions(HOME, DECEMBER, 1))
    expect(second.rows).toEqual((await by('date_desc')).slice(transactions.PAGE_SIZE, 2 * transactions.PAGE_SIZE))
  })

  it('adds up in reports, budgets and balances', async () => {
    const totals = await december()
    const series = await read(() => reports.useMonthlySeries(HOME, 12, DECEMBER.to))
    expect(series.map((m) => m.month).slice(-2)).toEqual(['2026-11-01', '2026-12-01'])
    expect(series).toHaveLength(12)
    expect(series.at(-1)).toMatchObject({ income: totals.income, expense: totals.expense })

    const spending = new Map((await read(() => reports.useSpendingByCategory(HOME, DECEMBER.from, DECEMBER.to))).map((s) => [s.name, s.total]))
    const rows = await read(() => budgets.useBudgets(HOME, DECEMBER.from))
    expect(rows).toHaveLength(7)
    for (const b of rows) expect(b.spent, b.categoryName).toBe(spending.get(b.categoryName))

    const held = await read(() => accounts.useAccounts(HOME, { includeArchived: true }))
    const year = await transactions.fetchAllTransactions(HOME, { ...DECEMBER, from: '2026-01-01' })
    expect(sum(held, (a) => a.balance)).toBe(
      sum(held, (a) => Number(a.opening_balance)) + sum(year, (t) => (t.type === 'income' ? t.amount : t.type === 'expense' ? -t.amount : 0)),
    )
  })

  it('has the small things: categories, people, profile, streak, and nothing pending', async () => {
    const all = await read(() => categories.useCategories(HOME, { includeArchived: true }))
    expect(all.map((c) => c.kind)).toEqual([...Array<string>(10).fill('expense'), ...Array<string>(3).fill('income')])
    const people = await read(() => workspaces.useMembers(HOME))
    expect(people.map((m) => [m.displayName, m.role])).toEqual([['Budi Wirawan', 'editor'], ['Ratna Wirawan', 'viewer'], ['Rina Wirawan', 'owner']])
    expect(await read(() => settings.useProfile(BUDI))).toMatchObject({ display_name: 'Budi Wirawan' })
    expect(loggingStreak(await read(() => transactions.useLoggingDays(HOME)), '2026-12-24')).toMatchObject({ length: 6 })
    expect(await read(() => workspaces.useInvitations(HOME, true))).toEqual([])
    expect(await read(() => settings.useQuickAddTokens(HOME))).toEqual([])
    expect(await read(() => settings.useQuickAddLayouts(HOME))).toBe(0)
  })

  it('has a correction by the other one in the history of its newest entry, and of a ride', async () => {
    const story = async (search: string) => {
      const [tx] = await transactions.fetchAllTransactions(HOME, { ...DECEMBER, search })
      const trail = await read(() => transactions.useAuditTrail(HOME, tx!.id))
      return trail.map((e) => [e.action, e.actor_id, (e.after as { amount: number }).amount])
    }
    expect(await story('')).toEqual([['update', RINA, 256_000], ['insert', BUDI, 250_000]])
    expect(await story('late meeting')).toEqual([['update', BUDI, 30_500], ['insert', RINA, 30_000]])
  })
})

describe('changing the sample', () => {
  it('writes an entry once, tells its history, guards a stale edit, and forgets it', async () => {
    const [bca, food, before] = [await named('BCA'), await category('Food'), await december()]
    const input: transactions.TransactionInput = {
      type: 'expense', amount: 30_000, occurred_on: '2026-12-24', account_id: bca.id, transfer_account_id: null, category_id: food.id, payee: 'Warung', note: null,
    }
    const entry = { input, clientRequestId: 'c0000000-0000-4000-8000-000000000001' }
    const made = await write(() => transactions.useCreateTransaction(HOME, RINA), entry)
    expect((await write(() => transactions.useCreateTransaction(HOME, RINA), entry)).id).toBe(made.id)
    expect((await december()).expense).toBe(before.expense + 30_000)
    expect((await named('BCA')).balance).toBe(bca.balance - 30_000)

    await lookAs(BUDI)
    const edit = { id: made.id, updatedAt: made.updated_at, input: { ...input, amount: 30_500 } }
    await write(() => transactions.useUpdateTransaction(HOME), edit)
    await expect(write(() => transactions.useUpdateTransaction(HOME), { ...edit, updatedAt: '2020-01-01' })).rejects.toThrow(ConflictError)
    const trail = await read(() => transactions.useAuditTrail(HOME, made.id))
    expect(trail.map((e) => [e.action, e.actor_id, (e.before as { amount: number } | null)?.amount]).sort()).toEqual([
      ['insert', RINA, undefined], ['update', BUDI, 30_000],
    ])

    await write(() => transactions.useDeleteTransaction(HOME), made.id)
    expect(await december()).toEqual(before)
  })

  it('keeps the rules the database has for dates, names and the last owner', async () => {
    const bca = await named('BCA')
    const early = { type: 'expense' as const, amount: 1_000, occurred_on: '2025-12-31', account_id: bca.id, transfer_account_id: null, category_id: (await category('Food')).id, payee: null, note: null }
    expect(await refusal(write(() => transactions.useCreateTransaction(HOME, RINA), { input: early, clientRequestId: 'c0000000-0000-4000-8000-000000000002' }))).toMatch(/before BCA opened/)
    expect(await refusal(write(() => accounts.useCreateAccount(HOME, RINA), { name: 'bca', type: 'bank', opening_balance: 0, opening_date: '2026-01-01' }))).toBe('That already exists.')
    const rina = (await read(() => workspaces.useMembers(HOME))).find((m) => m.userId === RINA)!
    expect(await refusal(write(() => workspaces.useUpdateMemberRole(HOME), { userId: RINA, role: 'viewer', updatedAt: rina.updatedAt }))).toBe('A workspace must keep at least one owner')
    expect(await refusal(write(() => workspaces.useRemoveMember(HOME), RINA))).toBe('A workspace must keep at least one owner')
  })

  it('opens, edits and archives accounts and categories', async () => {
    const jago = await write(() => accounts.useCreateAccount(HOME, RINA), { name: 'Jago', type: 'bank', opening_balance: 0, opening_date: '2026-12-01' })
    const richer = await write(() => accounts.useUpdateAccount(HOME), { id: jago.id, updatedAt: jago.updated_at, name: 'Jago', type: 'bank', opening_balance: 5_000, opening_date: '2026-12-01' })
    expect((await named('Jago')).balance).toBe(5_000)
    await write(() => accounts.useSetAccountArchived(HOME), { id: jago.id, archived: true, updatedAt: richer.updated_at })
    expect(await named('Jago')).toBeUndefined()

    const pets = await write(() => categories.useCreateCategory(HOME, RINA), { name: 'Pets', kind: 'expense', icon: 'paw-print' })
    await write(() => categories.useUpdateCategory(HOME), { id: pets.id, updatedAt: pets.updated_at, archived_at: '2026-12-24T00:00:00Z' })
    expect(await category('Pets')).toBeUndefined()
  })

  it('sets, changes, copies and removes budgets', async () => {
    const january = '2027-01-01'
    const list = () => read(() => budgets.useBudgets(HOME, january))
    const food = await category('Food')
    await write(() => budgets.useSetBudget(HOME, RINA, january), { categoryId: food.id, amount: 100_000 })
    // One budget per category and month: setting it again changes the same one.
    await write(() => budgets.useSetBudget(HOME, RINA, january), { categoryId: food.id, amount: 200_000 })
    const [only, ...others] = await list()
    expect(others).toEqual([])
    await write(() => budgets.useUpdateBudget(HOME, january), { id: only!.budgetId, amount: 300_000, updatedAt: only!.updatedAt })
    expect(await write(() => budgets.useCopyPreviousBudgets(HOME, january), undefined)).toBe(6)
    expect((await list()).find((b) => b.categoryId === food.id)).toMatchObject({ amount: 300_000 })
    await write(() => budgets.useDeleteBudget(HOME, january), only!.budgetId)
    expect(await list()).toHaveLength(6)
  })

  it('starts and renames a workspace, and renames a person', async () => {
    const id = await write(() => workspaces.useCreateSharedWorkspace(RINA), 'Beach house')
    expect(await read(() => categories.useCategories(id))).not.toHaveLength(0)
    const { data } = await supabase.from('workspaces').select('*').eq('id', id).single()
    expect(await write(() => workspaces.useRenameWorkspace(RINA), { id, name: 'Villa', updatedAt: data!.updated_at })).toMatchObject({ name: 'Villa' })
    const me = await read(() => settings.useProfile(RINA))
    expect(await write(() => settings.useUpdateProfile(RINA), { displayName: 'Rina W', updatedAt: me!.updated_at })).toMatchObject({ display_name: 'Rina W' })
  })

  it('says in words what only a real household can do', async () => {
    const SAMPLE = 'This does not work in the sample household.'
    expect(await refusal(write(() => workspaces.useCreateInvitation(HOME), { email: 'a@example.com', role: 'editor', ttlHours: 24 }))).toBe(SAMPLE)
    expect(await refusal(write(() => workspaces.useRevokeInvitation(HOME), 'x'))).toBe(SAMPLE)
    expect(await refusal(write(() => settings.useCreateQuickAddToken(HOME), null))).toBe(SAMPLE)
    expect(await refusal(supabase.rpc('accept_invitation', { p_token: 'x' }).throwOnError())).toBe(SAMPLE)
  })

  it('lets a viewer look and nothing more, and shuts out who was removed', async () => {
    const before = await december()
    const gojek = (await transactions.fetchAllTransactions(HOME, { ...DECEMBER, search: 'gojek' }))[0]!
    await lookAs(RATNA)
    expect(await december()).toEqual(before)
    const denied = 'You do not have permission to do that.'
    expect(await refusal(write(() => transactions.useDeleteTransaction(HOME), gojek.id))).toBe(denied)
    expect(await refusal(write(() => budgets.useCopyPreviousBudgets(HOME, '2027-02-01'), undefined))).toBe(denied)

    await lookAs(RINA)
    const ratna = (await read(() => workspaces.useMembers(HOME))).find((m) => m.userId === RATNA)!
    await write(() => workspaces.useUpdateMemberRole(HOME), { userId: RATNA, role: 'editor', updatedAt: ratna.updatedAt })
    await write(() => workspaces.useRemoveMember(HOME), RATNA)
    await lookAs(RATNA)
    expect(await refusal(december())).toBe('You do not have access to this workspace')
    expect(await transactions.fetchAllTransactions(HOME, DECEMBER)).toEqual([])
  })
})
