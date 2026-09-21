import { downloadCsv, toCsv, type CsvColumn } from '@/lib/csv'
import { REPORTING_TIME_ZONE } from '@/lib/dates'
import type { Account, Category, Transaction } from '@/types/database'

/**
 * CSV export.
 *
 * Columns (documented in the README under "Exports"):
 *   Date, Type, Amount, Direction, Account, To account, Category, Payee, Note, Created at
 *
 * Amount is always a positive whole number of rupiah with no separators, so a
 * spreadsheet reads it as a number in any locale; Direction carries the sign.
 * Dates are the transaction's calendar date in Asia/Jakarta; "Created at" is
 * the UTC audit timestamp.
 */
export type ExportRow = Transaction

export function buildTransactionCsv(
  rows: ExportRow[],
  accounts: Account[],
  categories: Category[],
): string {
  const accountName = new Map(accounts.map((a) => [a.id, a.name]))
  const categoryName = new Map(categories.map((c) => [c.id, c.name]))

  const columns: CsvColumn<ExportRow>[] = [
    { header: 'Date', value: (r) => r.occurred_on },
    { header: 'Type', value: (r) => r.type },
    { header: 'Amount', value: (r) => r.amount },
    {
      header: 'Direction',
      value: (r) => (r.type === 'income' ? 'in' : r.type === 'expense' ? 'out' : 'move'),
    },
    { header: 'Account', value: (r) => accountName.get(r.account_id) ?? r.account_id },
    {
      header: 'To account',
      value: (r) => (r.transfer_account_id ? (accountName.get(r.transfer_account_id) ?? r.transfer_account_id) : ''),
    },
    {
      header: 'Category',
      value: (r) => (r.category_id ? (categoryName.get(r.category_id) ?? r.category_id) : ''),
    },
    { header: 'Payee', value: (r) => r.payee ?? '' },
    { header: 'Note', value: (r) => r.note ?? '' },
    { header: 'Created at (UTC)', value: (r) => r.created_at },
  ]

  return toCsv(rows, columns)
}

export function exportTransactions(
  rows: ExportRow[],
  accounts: Account[],
  categories: Category[],
  workspaceName: string,
): void {
  const slug = workspaceName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const stamp = new Intl.DateTimeFormat('en-CA', { timeZone: REPORTING_TIME_ZONE }).format(new Date())
  downloadCsv(`arus-${slug || 'workspace'}-${stamp}.csv`, buildTransactionCsv(rows, accounts, categories))
}
