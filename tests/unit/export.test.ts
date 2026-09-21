import { describe, expect, it } from 'vitest'
import { buildTransactionCsv } from '@/features/transactions/export'
import type { Account, Category, Transaction } from '@/types/database'

const account = (id: string, name: string) => ({ id, name }) as Account
const category = (id: string, name: string) => ({ id, name }) as Category

const tx = (over: Partial<Transaction>): Transaction =>
  ({
    id: 't1',
    occurred_on: '2026-09-21',
    type: 'expense',
    amount: 250000,
    account_id: 'a1',
    transfer_account_id: null,
    category_id: 'c1',
    payee: null,
    note: null,
    created_at: '2026-09-21T03:00:00.000Z',
    ...over,
  }) as Transaction

const accounts = [account('a1', 'Bank'), account('a2', 'Cash')]
const categories = [category('c1', 'Groceries')]

describe('buildTransactionCsv', () => {
  it('writes the documented header and resolves names', () => {
    const csv = buildTransactionCsv([tx({})], accounts, categories)
    const [header, row] = csv.replace('\uFEFF', '').trimEnd().split('\r\n')
    expect(header).toBe(
      'Date,Type,Amount,Direction,Account,To account,Category,Payee,Note,Created at (UTC)',
    )
    expect(row).toBe('2026-09-21,expense,250000,out,Bank,,Groceries,,,2026-09-21T03:00:00.000Z')
  })

  it('marks direction per type and names both sides of a transfer', () => {
    const csv = buildTransactionCsv(
      [
        tx({ id: 'i', type: 'income', amount: 2000000, category_id: null }),
        tx({ id: 'x', type: 'transfer', amount: 100000, transfer_account_id: 'a2', category_id: null }),
      ],
      accounts,
      categories,
    )
    const rows = csv.trimEnd().split('\r\n').slice(1)
    expect(rows[0]).toContain(',income,2000000,in,Bank,,')
    expect(rows[1]).toContain(',transfer,100000,move,Bank,Cash,')
  })

  it('neutralises a formula payload coming from a free-text field', () => {
    const csv = buildTransactionCsv([tx({ payee: '=cmd|"/c calc"!A1' })], accounts, categories)
    expect(csv).toContain('"\'=cmd')
    expect(csv).not.toContain(',=cmd')
  })

  it('starts with a BOM and ends every line with CRLF so Excel reads UTF-8', () => {
    const csv = buildTransactionCsv([tx({ note: 'Kopi susu — pagi' })], accounts, categories)
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv.endsWith('\r\n')).toBe(true)
  })
})
