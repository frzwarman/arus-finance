/**
 * CSV export.
 *
 * Two separate concerns, deliberately kept apart:
 *
 * 1. RFC 4180 quoting, so commas, quotes and newlines survive a round trip.
 * 2. Formula-injection defence. A cell beginning with =, +, -, @ or a control
 *    character is executed as a formula by Excel, Sheets and LibreOffice when
 *    the file is opened. A hostile payee name like `=HYPERLINK(...)` in a
 *    shared workspace would otherwise run on a co-member's machine. Such cells
 *    are prefixed with an apostrophe, which every spreadsheet strips on import.
 */

const RISKY_PREFIX = /^[=+\-@\t\r]/

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return ''

  let text = String(value)
  if (RISKY_PREFIX.test(text)) text = `'${text}`

  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

export type CsvColumn<Row> = {
  header: string
  value: (row: Row) => unknown
}

export function toCsv<Row>(rows: readonly Row[], columns: readonly CsvColumn<Row>[]): string {
  const lines = [columns.map((c) => escapeCsvCell(c.header)).join(',')]
  for (const row of rows) {
    lines.push(columns.map((c) => escapeCsvCell(c.value(row))).join(','))
  }
  // CRLF and a UTF-8 BOM are what spreadsheets expect; without the BOM, Excel
  // mangles non-ASCII payee names.
  return `\uFEFF${lines.join('\r\n')}\r\n`
}

export function downloadCsv(filename: string, csv: string): void {
  downloadBlob(filename, new Blob([csv], { type: 'text/csv;charset=utf-8' }))
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
