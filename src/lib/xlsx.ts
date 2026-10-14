import type { CsvColumn } from '@/lib/csv'

/**
 * Minimal single-sheet XLSX writer: an uncompressed zip of six XML parts.
 *
 * The sheet opens tidy: bold shaded header row, frozen, with filter buttons,
 * and columns sized to their content. Columns may declare a type so dates and
 * money become real cells a spreadsheet can sort and sum. Everything else is
 * an inline string, which a spreadsheet never evaluates, so the CSV
 * formula-injection guard isn't needed.
 * ponytail: no compression; swap for a library if exports grow past a few MB.
 */
export type XlsxColumn<Row> = CsvColumn<Row> & {
  /** date: 'YYYY-MM-DD'. datetime: an ISO timestamp, shown in UTC. money: whole number, thousands separators. */
  type?: 'date' | 'datetime' | 'money'
}

// cellXfs indexes in STYLES below.
const STYLE = { header: 1, date: 2, datetime: 3, money: 4 } as const

const STYLES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="2"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/><numFmt numFmtId="165" formatCode="yyyy-mm-dd hh:mm"/></numFmts>' +
  '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>' +
  '<fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FFE7ECEA"/></patternFill></fill></fills>' +
  '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>' +
  '<border><left/><right/><top/><bottom style="thin"><color rgb="FFB8C2BE"/></bottom><diagonal/></border></borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
  '<cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
  '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>' +
  '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
  '<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '</styleSheet>'

// XML 1.0 forbids most control characters; Excel refuses the file if present.
// eslint-disable-next-line no-control-regex
const INVALID_XML = /[\x00-\x08\x0B\x0C\x0E-\x1F￾￿]/g

function escapeXml(text: string): string {
  return text
    .replace(INVALID_XML, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function columnName(index: number): string {
  let name = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    name = String.fromCharCode(65 + ((n - 1) % 26)) + name
  }
  return name
}

const DAY_MS = 86_400_000
const EXCEL_EPOCH_OFFSET = 25_569 // days from 1899-12-30 to 1970-01-01

/** Excel serial date, or null when the text doesn't parse. */
function serial(text: string, type: 'date' | 'datetime'): number | null {
  const ms = type === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(text) ? Date.parse(`${text}T00:00:00Z`) : Date.parse(text)
  if (Number.isNaN(ms)) return null
  return ms / DAY_MS + EXCEL_EPOCH_OFFSET
}

function stringCell(ref: string, text: string, style = 0): string {
  const s = style ? ` s="${style}"` : ''
  return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${escapeXml(text)}</t></is></c>`
}

function cell(ref: string, value: unknown, type: XlsxColumn<unknown>['type']): string {
  if (value === null || value === undefined || value === '') return ''
  if ((type === 'date' || type === 'datetime') && typeof value === 'string') {
    const n = serial(value, type)
    if (n !== null) return `<c r="${ref}" s="${STYLE[type]}"><v>${n}</v></c>`
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    return `<c r="${ref}"${type === 'money' ? ` s="${STYLE.money}"` : ''}><v>${value}</v></c>`
  }
  return stringCell(ref, String(value))
}

/** Character width a column needs, so nothing opens as ##### or clipped. */
function columnWidth<Row>(rows: readonly Row[], column: XlsxColumn<Row>): number {
  let chars = column.header.length + 3 // room for the filter button
  if (column.type === 'date') chars = Math.max(chars, 10)
  else if (column.type === 'datetime') chars = Math.max(chars, 16)
  else {
    for (const row of rows) {
      const value = column.value(row)
      if (value === null || value === undefined) continue
      const shown = column.type === 'money' && typeof value === 'number' ? value.toLocaleString('en-US') : String(value)
      chars = Math.max(chars, shown.length)
    }
  }
  return Math.min(chars + 2, 60)
}

function sheetXml<Row>(rows: readonly Row[], columns: readonly XlsxColumn<Row>[]): string {
  const lastRef = `${columnName(columns.length - 1)}${rows.length + 1}`
  const header = columns.map((c, i) => stringCell(`${columnName(i)}1`, c.header, STYLE.header)).join('')
  const body = rows.map((row, r) => {
    const cells = columns.map((c, i) => cell(`${columnName(i)}${r + 2}`, c.value(row), c.type)).join('')
    return `<row r="${r + 2}">${cells}</row>`
  })
  const cols = columns
    .map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${columnWidth(rows, c)}" customWidth="1"/>`)
    .join('')
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetViews><sheetView workbookViewId="0">' +
    '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' +
    '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>' +
    `<cols>${cols}</cols>` +
    `<sheetData><row r="1">${header}</row>${body.join('')}</sheetData>` +
    `<autoFilter ref="A1:${lastRef}"/></worksheet>`
  )
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const b of bytes) crc = CRC_TABLE[(crc ^ b) & 0xff]! ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

/** Stored (method 0) zip. DOS date 1980-01-01 so every file is byte-identical for the same input. */
function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder()
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0

  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name)
    const data = encoder.encode(content)
    const crc = crc32(data)

    const local = new Uint8Array(30 + nameBytes.length + data.length)
    const lv = new DataView(local.buffer)
    lv.setUint32(0, 0x04034b50, true)
    lv.setUint16(4, 20, true)
    lv.setUint16(12, 33, true) // date: 1980-01-01
    lv.setUint32(14, crc, true)
    lv.setUint32(18, data.length, true)
    lv.setUint32(22, data.length, true)
    lv.setUint16(26, nameBytes.length, true)
    local.set(nameBytes, 30)
    local.set(data, 30 + nameBytes.length)

    const central = new Uint8Array(46 + nameBytes.length)
    const cv = new DataView(central.buffer)
    cv.setUint32(0, 0x02014b50, true)
    cv.setUint16(4, 20, true)
    cv.setUint16(6, 20, true)
    cv.setUint16(14, 33, true)
    cv.setUint32(16, crc, true)
    cv.setUint32(20, data.length, true)
    cv.setUint32(24, data.length, true)
    cv.setUint16(28, nameBytes.length, true)
    cv.setUint32(42, offset, true)
    central.set(nameBytes, 46)

    locals.push(local)
    centrals.push(central)
    offset += local.length
  }

  const centralSize = centrals.reduce((sum, c) => sum + c.length, 0)
  const end = new Uint8Array(22)
  const ev = new DataView(end.buffer)
  ev.setUint32(0, 0x06054b50, true)
  ev.setUint16(8, centrals.length, true)
  ev.setUint16(10, centrals.length, true)
  ev.setUint32(12, centralSize, true)
  ev.setUint32(16, offset, true)

  const out = new Uint8Array(offset + centralSize + end.length)
  let at = 0
  for (const part of [...locals, ...centrals, end]) {
    out.set(part, at)
    at += part.length
  }
  return out
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const SHEET_MAIN = 'application/vnd.openxmlformats-officedocument.spreadsheetml'

export function toXlsx<Row>(
  rows: readonly Row[],
  columns: readonly XlsxColumn<Row>[],
  sheetName = 'Sheet1',
): Uint8Array<ArrayBuffer> {
  const filterRange = `'${sheetName.replace(/'/g, "''")}'!$A$1:$${columnName(columns.length - 1)}$${rows.length + 1}`
  return zip({
    '[Content_Types].xml':
      `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      `<Override PartName="/xl/workbook.xml" ContentType="${SHEET_MAIN}.sheet.main+xml"/>` +
      `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="${SHEET_MAIN}.worksheet+xml"/>` +
      `<Override PartName="/xl/styles.xml" ContentType="${SHEET_MAIN}.styles+xml"/>` +
      '</Types>',
    '_rels/.rels':
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml':
      `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}">` +
      `<sheets><sheet name="${escapeXml(sheetName)}" sheetId="1" r:id="rId1"/></sheets>` +
      `<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">${escapeXml(filterRange)}</definedName></definedNames>` +
      '</workbook>',
    'xl/_rels/workbook.xml.rels':
      `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="${REL}/worksheet" Target="worksheets/sheet1.xml"/>` +
      `<Relationship Id="rId2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': STYLES,
    'xl/worksheets/sheet1.xml': sheetXml(rows, columns),
  })
}
