import { downloadBlob, downloadCsv, toCsv } from '@/lib/csv'
import { REPORTING_TIME_ZONE } from '@/lib/dates'
import { toXlsx, type XlsxColumn } from '@/lib/xlsx'
import type { Account, Category, Transaction } from '@/types/database'

/**
 * CSV / XLSX export. Both formats share the same columns.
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

export type ExportFormat = 'csv' | 'xlsx'

function transactionColumns(accounts: Account[], categories: Category[]): XlsxColumn<ExportRow>[] {
  const accountName = new Map(accounts.map((a) => [a.id, a.name]))
  const categoryName = new Map(categories.map((c) => [c.id, c.name]))

  return [
    { header: 'Date', type: 'date', value: (r) => r.occurred_on },
    { header: 'Type', value: (r) => r.type },
    { header: 'Amount', type: 'money', value: (r) => r.amount },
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
    { header: 'Created at (UTC)', type: 'datetime', value: (r) => r.created_at },
  ]
}

export function buildTransactionCsv(rows: ExportRow[], accounts: Account[], categories: Category[]): string {
  return toCsv(rows, transactionColumns(accounts, categories))
}

export function buildTransactionXlsx(rows: ExportRow[], accounts: Account[], categories: Category[]): Uint8Array<ArrayBuffer> {
  return toXlsx(rows, transactionColumns(accounts, categories), 'Transactions')
}

export function exportTransactions(
  rows: ExportRow[],
  accounts: Account[],
  categories: Category[],
  workspaceName: string,
  format: ExportFormat = 'csv',
): void {
  const slug = workspaceName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const stamp = new Intl.DateTimeFormat('en-CA', { timeZone: REPORTING_TIME_ZONE }).format(new Date())
  const base = `arus-${slug || 'workspace'}-${stamp}`
  if (format === 'xlsx') {
    const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    downloadBlob(`${base}.xlsx`, new Blob([buildTransactionXlsx(rows, accounts, categories)], { type }))
  } else {
    downloadCsv(`${base}.csv`, buildTransactionCsv(rows, accounts, categories))
  }
}
