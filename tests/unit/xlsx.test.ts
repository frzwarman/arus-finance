import { crc32 } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { toXlsx } from '@/lib/xlsx'

/** Reads a stored (uncompressed) zip back into name -> text, checking each CRC. */
function unzip(bytes: Uint8Array): Record<string, string> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const decoder = new TextDecoder()
  const files: Record<string, string> = {}
  let at = 0
  while (view.getUint32(at, true) === 0x04034b50) {
    const crc = view.getUint32(at + 14, true)
    const size = view.getUint32(at + 18, true)
    const nameLength = view.getUint16(at + 26, true)
    const name = decoder.decode(bytes.subarray(at + 30, at + 30 + nameLength))
    const data = bytes.subarray(at + 30 + nameLength, at + 30 + nameLength + size)
    expect(crc32(data)).toBe(crc)
    files[name] = decoder.decode(data)
    at += 30 + nameLength + size
  }
  return files
}

describe('toXlsx', () => {
  const columns = [
    { header: 'Payee', value: (r: { payee: string; amount: number }) => r.payee },
    { header: 'Amount', value: (r: { payee: string; amount: number }) => r.amount },
  ]

  it('writes a valid package with numeric and string cells', () => {
    const files = unzip(toXlsx([{ payee: 'Warung <Tegal> & Co', amount: 150000 }], columns))
    expect(Object.keys(files)).toContain('xl/worksheets/sheet1.xml')
    const sheet = files['xl/worksheets/sheet1.xml']
    expect(sheet).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">Warung &lt;Tegal&gt; &amp; Co</t></is></c>')
    expect(sheet).toContain('<c r="B2"><v>150000</v></c>')
  })

  it('keeps formula-looking text as a string and drops XML-invalid characters', () => {
    const sheet = unzip(toXlsx([{ payee: '=HYPERLINK("x")\u0007', amount: 1 }], columns))['xl/worksheets/sheet1.xml']
    expect(sheet).toContain('t="inlineStr"><is><t xml:space="preserve">=HYPERLINK(&quot;x&quot;)</t>')
    expect(sheet).not.toContain('<f>')
  })

  it('writes typed dates and money, and a frozen, filterable, styled header', () => {
    const typed = [
      { header: 'Date', type: 'date' as const, value: (r: { d: string; t: string; a: number }) => r.d },
      { header: 'Created', type: 'datetime' as const, value: (r: { d: string; t: string; a: number }) => r.t },
      { header: 'Amount', type: 'money' as const, value: (r: { d: string; t: string; a: number }) => r.a },
    ]
    const files = unzip(toXlsx([{ d: '2026-10-14', t: '2026-10-14T06:00:00+00:00', a: 1500000 }], typed, 'Transactions'))
    const sheet = files['xl/worksheets/sheet1.xml']
    // 2026-10-14 is Excel serial 46309; 06:00 is a quarter day.
    expect(sheet).toContain('<c r="A2" s="2"><v>46309</v></c>')
    expect(sheet).toContain('<c r="B2" s="3"><v>46309.25</v></c>')
    expect(sheet).toContain('<c r="C2" s="4"><v>1500000</v></c>')
    expect(sheet).toContain('<c r="A1" s="1" t="inlineStr">')
    expect(sheet).toContain('state="frozen"')
    expect(sheet).toContain('<autoFilter ref="A1:C2"/>')
    expect(files['xl/workbook.xml']).toContain("'Transactions'!$A$1:$C$2")
    expect(files['xl/styles.xml']).toContain('<cellXfs count="5">')
  })

  it('falls back to text when a date does not parse', () => {
    const cols = [{ header: 'Date', type: 'date' as const, value: (r: { d: string }) => r.d }]
    const sheet = unzip(toXlsx([{ d: 'not a date' }], cols))['xl/worksheets/sheet1.xml']
    expect(sheet).toContain('<c r="A2" t="inlineStr"><is><t xml:space="preserve">not a date</t>')
  })
})
