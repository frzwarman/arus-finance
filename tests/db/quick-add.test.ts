import { beforeEach, describe, expect, it } from 'vitest'
import { asOperator, asUser, expectDenied, type Actor, type Db } from './harness'
import { addAccount, buildWorld, type World } from './fixtures'

/** The Shortcut calls with only the anon key: role anon, no user claims. */
async function asAnon<T>(db: Db, fn: (db: Db) => Promise<T>): Promise<T> {
  await db.exec(`set role anon; select set_config('request.jwt.claims', '{"role":"anon"}', false);`)
  try {
    return await fn(db)
  } finally {
    await db.exec(`reset role; select set_config('request.jwt.claims', '', false);`)
  }
}

const newToken = (db: Db, actor: Actor, account: string) =>
  asUser(db, actor, async (d) =>
    (await d.query<{ t: string }>(`select public.create_quick_add_token($1) as t`, [account]))
      .rows[0]!.t,
  )

/** A booking has id/duplicate; an ask (p_ask) has categories and/or accounts instead. */
type QuickAddResult = {
  id?: string
  duplicate?: boolean
  message: string
  categories?: string[]
  accounts?: string[]
}

/** Named args only; anything omitted takes the function default. */
const quickAdd = (db: Db, token: string, args: Record<string, unknown> = {}) => {
  const all = { amount: 150_000, type: 'expense', occurred_on: '2025-03-10', ...args }
  const entries = Object.entries(all).filter(([, v]) => v !== undefined)
  const named = entries.map(([k], i) => `, p_${k} => $${i + 2}`).join('')
  return asAnon(db, async (d) =>
    (await d.query<{ r: QuickAddResult }>(
      `select public.quick_add(p_token => $1${named}) as r`,
      [token, ...entries.map(([, v]) => v)],
    )).rows[0]!.r,
  )
}

/** As the Shortcut sends it: token + OCR text, nothing else. */
const fromScreenshot = (db: Db, token: string, text: string, extra: Record<string, unknown> = {}) =>
  quickAdd(db, token, { amount: undefined, type: undefined, occurred_on: undefined, text, ...extra })

const parse = (db: Db, text: string) =>
  asOperator(db, async (d) =>
    (await d.query<{ amount: string | null; payee: string | null; occurred_on: string | null }>(
      `select amount::text, payee, occurred_on::text from app.parse_receipt($1)`, [text],
    )).rows[0]!,
  )

const BCA = `Transfer Berhasil
07 Okt 2026 14:32:10
Ke
KOPI KENANGAN
BCA - 1234567890
Nominal
Rp 150.000,00
Biaya Admin
Rp 2.500,00
Total
Rp 152.500,00`

describe('quick add', () => {
  let w: World
  let db: Db
  let bca: string

  beforeEach(async () => {
    w = await buildWorld()
    db = w.db
    bca = await addAccount(db, w.alice, w.personalA, 'BCA', 0)
  })

  it('books an expense into the token account as its owner, with Other as fallback', async () => {
    const token = await newToken(db, w.alice, bca)
    const result = await quickAdd(db, token, { payee: 'Kopi Kenangan', category: 'Coffee??' })
    expect(result.message).toBe('Spent Rp 150.000 · Kopi Kenangan · Other · BCA')

    const row = await asOperator(db, async (d) =>
      (await d.query<{ account_id: string; created_by: string; category: string; payee: string; actor: string }>(
        `select t.account_id, t.created_by, c.name as category, t.payee, a.actor_id as actor
         from public.transactions t
         join public.categories c on c.id = t.category_id
         join public.audit_events a on a.entity_id = t.id
         where t.id = $1`,
        [result.id],
      )).rows[0]!,
    )
    expect(row).toEqual({
      account_id: bca, created_by: w.alice.id, category: 'Other', payee: 'Kopi Kenangan', actor: w.alice.id,
    })
  })

  it('uses a named category, case-insensitively, and books income', async () => {
    const token = await newToken(db, w.alice, bca)
    const { id } = await quickAdd(db, token, { type: 'income', category: 'salary', amount: 2_000_000 })
    const name = await asOperator(db, async (d) =>
      (await d.query<{ name: string }>(
        `select c.name from public.transactions t join public.categories c on c.id = t.category_id
         where t.id = $1`, [id],
      )).rows[0]!.name,
    )
    expect(name).toBe('Salary')
  })

  it('rejects an unknown token and a reissued one', async () => {
    const old = await newToken(db, w.alice, bca)
    await newToken(db, w.alice, bca)
    for (const token of ['nope', old]) {
      const error = await expectDenied(() => quickAdd(db, token))
      expect(error.message).toMatch(/not valid/i)
    }
  })

  it('stops working once the owner loses write access', async () => {
    const joint = await addAccount(db, w.alice, w.shared, 'Joint', 0)
    const token = await newToken(db, w.bob, joint)
    await quickAdd(db, token)

    await asUser(db, w.alice, (d) =>
      d.query(`update public.workspace_members set role = 'viewer' where workspace_id = $1 and user_id = $2`,
        [w.shared, w.bob.id]),
    )
    const error = await expectDenied(() => quickAdd(db, token))
    expect(error.message).toMatch(/no longer add/i)
  })

  it('only issues tokens for accounts the caller can write to', async () => {
    const joint = await addAccount(db, w.alice, w.shared, 'Joint', 0)
    for (const [actor, account] of [[w.carol, bca], [w.bob, bca], [w.vera, joint]] as const) {
      const error = await expectDenied(() => newToken(db, actor, account))
      expect(error.message).toMatch(/can edit/i)
    }
  })

  it('shows people only their own tokens, never the hash', async () => {
    await newToken(db, w.alice, bca)
    const seen = (actor: Actor) =>
      asUser(db, actor, async (d) =>
        (await d.query(`select id from public.quick_add_tokens`)).rows.length,
      )
    expect(await seen(w.alice)).toBe(1)
    expect(await seen(w.bob)).toBe(0)
    await expectDenied(() =>
      asUser(db, w.alice, (d) => d.query(`select token_hash from public.quick_add_tokens`)),
    )
    await expectDenied(() => asAnon(db, (d) => d.query(`select id from public.quick_add_tokens`)))
  })

  it('books a BCA receipt from OCR text alone, once', async () => {
    const token = await newToken(db, w.alice, bca)
    const first = await fromScreenshot(db, token, BCA)
    expect(first).toMatchObject({
      duplicate: false, message: 'Spent Rp 152.500 · KOPI KENANGAN · Other · BCA',
    })
    const again = await fromScreenshot(db, token, BCA)
    expect(again).toMatchObject({ id: first.id, duplicate: true })
    expect(again.message).toMatch(/^Already saved · Spent Rp 152.500/)
  })

  it('repeats the category or transfer a payee got last time', async () => {
    await addAccount(db, w.alice, w.personalA, 'GoPay', 0, '2025-01-01', 'ewallet')
    const token = await newToken(db, w.alice, bca)
    const food = await quickAdd(db, token, { payee: 'Kopi Kenangan', category: 'Food' })
    expect(food.message).toContain('· Food ·')
    const coffee = await fromScreenshot(db, token, BCA.replace('KOPI KENANGAN', 'Kopi Kenangan'))
    expect(coffee.message).toBe('Spent Rp 152.500 · Kopi Kenangan · Food · BCA')

    const topUp = await quickAdd(db, token, { payee: 'GOPAY 0812', to_account: 'gopay', type: undefined })
    expect(topUp.message).toBe('Moved Rp 150.000 · GOPAY 0812 · BCA → GoPay')
    const learned = await fromScreenshot(db, token, BCA.replace('KOPI KENANGAN', 'GOPAY 0812'))
    expect(learned.message).toBe('Moved Rp 152.500 · GOPAY 0812 · BCA → GoPay')
  })

  it('refuses a transfer without a valid destination, and a receipt without an amount', async () => {
    const token = await newToken(db, w.alice, bca)
    for (const [args, pattern] of [
      [{ type: 'transfer' }, /p_to_account/],
      [{ to_account: 'BCA' }, /No other active account/],
      [{ amount: undefined, text: 'Transfer Berhasil\nKe\nSomeone' }, /Could not find an amount/],
    ] as const) {
      const error = await expectDenied(() => quickAdd(db, token, args))
      expect(error.message).toMatch(pattern)
    }
  })

  describe('with p_ask', () => {
    const NEXT_DAY = BCA.replace('07 Okt 2026 14:32:10', '08 Okt 2026 09:15:00')

    const booked = () =>
      asOperator(db, async (d) =>
        (await d.query<{ n: number }>(
          `select count(*)::int as n from public.transactions where account_id = $1`, [bca],
        )).rows[0]!.n,
      )

    it('asks instead of filing an unknown shop under Other, and books nothing', async () => {
      await asOperator(db, (d) =>
        d.query(`update public.categories set archived_at = now()
                 where workspace_id = $1 and name = 'Education'`, [w.personalA]),
      )
      const token = await newToken(db, w.alice, bca)
      expect(await fromScreenshot(db, token, BCA, { ask: true })).toEqual({
        message: 'What was Rp 152.500 · KOPI KENANGAN for?',
        categories: [
          'Bills', 'Entertainment', 'Food', 'Health', 'Other', 'Shopping', 'Transport',
          'Freelance (income)', 'Other Income (income)', 'Salary (income)',
        ],
      })
      expect(await booked()).toBe(0)
    })

    it('books an income pick from that list as income, then learns the sender as income', async () => {
      const token = await newToken(db, w.alice, bca)
      const incoming = (day: string) =>
        `Transfer Masuk\n${day} Okt 2026\nPengirim\nPT MAJU JAYA\nBCA - 9876543210\nNominal\nRp 18.500.000,00`
      expect((await fromScreenshot(db, token, incoming('25'), { ask: true })).categories).toContain('Salary (income)')
      const picked = await fromScreenshot(db, token, incoming('25'), { ask: true, category: 'Salary (income)' })
      expect(picked.message).toBe('Received Rp 18.500.000 · PT MAJU JAYA · Salary · BCA')
      expect(await fromScreenshot(db, token, incoming('26'), { ask: true })).toMatchObject({
        duplicate: false, message: 'Received Rp 18.500.000 · PT MAJU JAYA · Salary · BCA',
      })
    })

    it('treats "Other Income (income)" as a final pick, like Other', async () => {
      const token = await newToken(db, w.alice, bca)
      const picked = await fromScreenshot(db, token, BCA, { ask: true, category: 'Other Income (income)' })
      expect(picked.message).toBe('Received Rp 152.500 · KOPI KENANGAN · Other Income · BCA')
    })

    it('lists only expense categories when the Shortcut says it is an expense', async () => {
      const token = await newToken(db, w.alice, bca)
      const result = await fromScreenshot(db, token, BCA, { ask: true, type: 'expense' })
      expect(result.message).toBe('What was Rp 152.500 to KOPI KENANGAN for?')
      expect(result.categories).not.toContain('Salary (income)')
    })

    it('books the pick, then files that shop the same way without asking', async () => {
      const token = await newToken(db, w.alice, bca)
      const picked = await fromScreenshot(db, token, BCA, { ask: true, category: 'Food' })
      expect(picked.message).toBe('Spent Rp 152.500 · KOPI KENANGAN · Food · BCA')
      expect(await fromScreenshot(db, token, NEXT_DAY, { ask: true })).toMatchObject({
        duplicate: false, message: 'Spent Rp 152.500 · KOPI KENANGAN · Food · BCA',
      })
      expect(await booked()).toBe(2)
    })

    it('keeps asking when the shop name cannot be read', async () => {
      const token = await newToken(db, w.alice, bca)
      const receipt = (day: string) => `PT ABC CORP 2\nTotal Rp10.000,-\n${day}/10/2026`
      await fromScreenshot(db, token, receipt('07'), { ask: true, category: 'Food' })
      expect(await fromScreenshot(db, token, receipt('08'), { ask: true })).toMatchObject({
        message: 'What was Rp 10.000 for?',
      })
      expect(await booked()).toBe(1)
    })

    it('asks again about a shop last filed under Other, and books Other when picked', async () => {
      const token = await newToken(db, w.alice, bca)
      await fromScreenshot(db, token, BCA) // the old Shortcut: lands in Other
      expect(await fromScreenshot(db, token, NEXT_DAY, { ask: true })).toHaveProperty('categories')
      const other = await fromScreenshot(db, token, NEXT_DAY, { ask: true, category: 'Other' })
      expect(other.message).toBe('Spent Rp 152.500 · KOPI KENANGAN · Other · BCA')
      expect(await booked()).toBe(2)
    })

    it('never asks about a screenshot that is already saved', async () => {
      const token = await newToken(db, w.alice, bca)
      const first = await fromScreenshot(db, token, BCA)
      expect(await fromScreenshot(db, token, BCA, { ask: true })).toMatchObject({
        id: first.id, duplicate: true,
      })
    })

    it('books a learned transfer without asking', async () => {
      await addAccount(db, w.alice, w.personalA, 'GoPay', 0, '2025-01-01', 'ewallet')
      const token = await newToken(db, w.alice, bca)
      await quickAdd(db, token, { payee: 'GOPAY 0812', to_account: 'gopay', type: undefined })
      const topUp = await fromScreenshot(db, token, BCA.replace('KOPI KENANGAN', 'GOPAY 0812'), {
        ask: true,
      })
      expect(topUp.message).toBe('Moved Rp 152.500 · GOPAY 0812 · BCA → GoPay')
    })

    it('offers income categories for an income payee and books the pick as income', async () => {
      const token = await newToken(db, w.alice, bca)
      await quickAdd(db, token, { type: 'income', payee: 'PT MAJU' }) // lands in Other Income
      const ask = { type: undefined, payee: 'PT MAJU', ask: true }
      expect(await quickAdd(db, token, ask)).toEqual({
        message: 'What was Rp 150.000 from PT MAJU for?',
        categories: ['Freelance', 'Other Income', 'Salary'],
      })
      const picked = await quickAdd(db, token, { ...ask, category: 'Salary' })
      expect(picked.message).toBe('Received Rp 150.000 · PT MAJU · Salary · BCA')
    })
  })
})

describe('receipt parsing', () => {
  let db: Db
  beforeEach(async () => {
    db = (await buildWorld()).db
  })

  it('reads amount, payee and date across receipt styles', async () => {
    const cases: [string, { amount: string | null; payee: string | null; occurred_on: string | null }][] = [
      [BCA, { amount: '152500', payee: 'KOPI KENANGAN', occurred_on: '2026-10-07' }],
      [
        'Transfer Successful\nRecipient: Budi Santoso\nAmount IDR 1,500,000.00\nDate 05/10/2026',
        { amount: '1500000', payee: 'Budi Santoso', occurred_on: '2026-10-05' },
      ],
      [
        'QRIS\nNama Merchant\nINDOMARET 123\nRp. 23.400\n3 Mei 2026',
        { amount: '23400', payee: 'INDOMARET 123', occurred_on: '2026-05-03' },
      ],
      [
        // BCA QRIS, as OCR'd on an iPhone 14 Pro (RRN replaced).
        '14.22\nS BCA\nQRIS Payment Successful\n07 Oct 2026 12:23:44\nIDR 10,000.00\n'
          + 'Payment to\nWarung Nasii\nEgaa, CILAND\nAcquirer\nGOPAY\nRRN\n000000000\n'
          + 'View Details V\nDone',
        { amount: '10000', payee: 'Warung Nasii', occurred_on: '2026-10-07' },
      ],
      [
        // Incoming: no recipient label, so the sender is the payee.
        'Transfer Masuk\n25/10/2026\nPengirim\nPT MAJU JAYA\nRp 18.500.000,00',
        { amount: '18500000', payee: 'PT MAJU JAYA', occurred_on: '2026-10-25' },
      ],
      [
        'Dana Diterima\nDari: Siti Aminah\nIDR 250,000\n01/10/2026',
        { amount: '250000', payee: 'Siti Aminah', occurred_on: '2026-10-01' },
      ],
      [
        // Outgoing receipts often name both; the recipient wins.
        'Transfer Berhasil\nDari\nFARIZ WARMAN\nKe\nBUDI SANTOSO\nRp 75.000\n02/10/2026',
        { amount: '75000', payee: 'BUDI SANTOSO', occurred_on: '2026-10-02' },
      ],
      [
        'PT ABC CORP 2\nTotal Rp10.000,-\n31/02/2026',
        { amount: '10000', payee: null, occurred_on: null },
      ],
    ]
    for (const [text, expected] of cases) expect(await parse(db, text)).toEqual(expected)
  })
})

/** A BCA QRIS receipt as an iPhone OCRs it (shape from a real screenshot). */
const qris = (merchant: string, wrap: string, acquirer: string, clock = '14.22') =>
  `${clock}\nS BCA\nQRIS Payment Successful\n07 Oct 2026 12:23:44\nIDR 10,000.00\nPayment to\n` +
  `${merchant}\n${wrap}\nAcquirer\n${acquirer}\nRRN\n000000000\nView Details V\nDone`

/** A Jago transfer receipt: a different app, and it mentions BCA as the destination bank. */
const JAGO =
  '09.15\nJago\nTransfer berhasil\nKantong Utama\nRp 50.000\nKe\nBUDI SANTOSO\nBank BCA\n13 Okt 2026\nBagikan\nSelesai'

describe('quick add with an any-account token', () => {
  let w: World
  let db: Db

  const anyToken = (actor: Actor, workspace: string) =>
    asUser(db, actor, async (d) =>
      (await d.query<{ t: string }>(`select public.create_quick_add_token(p_workspace => $1) as t`, [workspace]))
        .rows[0]!.t,
    )

  const accountOf = (id: string) =>
    asOperator(db, async (d) =>
      (await d.query<{ name: string }>(
        `select a.name from public.transactions t join public.accounts a on a.id = t.account_id where t.id = $1`,
        [id],
      )).rows[0]!.name,
    )

  const booked = () =>
    asOperator(db, async (d) =>
      (await d.query<{ n: number }>(
        `select count(*)::int as n from public.transactions where workspace_id = $1`, [w.personalA],
      )).rows[0]!.n,
    )

  beforeEach(async () => {
    w = await buildWorld()
    db = w.db
    await addAccount(db, w.alice, w.personalA, 'BCA', 0)
    await addAccount(db, w.alice, w.personalA, 'GoPay', 0, '2025-01-01', 'ewallet')
    await addAccount(db, w.alice, w.personalA, 'Jago', 0)
  })

  it('fingerprints a receipt by its fixed wording, not its amounts, times or names', async () => {
    const print = await asOperator(db, async (d) =>
      (await d.query<{ f: string[] }>(`select app.receipt_fingerprint($1, $2) as f`, [
        qris('Warung Nasii', 'Egaa, CILAND', 'GOPAY'),
        'Warung Nasii',
      ])).rows[0]!.f,
    )
    expect(print).toEqual(['acquirer', 'done', 'payment to', 'qris payment successful', 'rrn', 's bca', 'view details v'])
  })

  it('asks which account for a layout it has never seen, naming the receipt\'s own bank first', async () => {
    const token = await anyToken(w.alice, w.personalA)
    const result = await fromScreenshot(db, token, qris('Warung Nasii', 'Egaa, CILAND', 'GOPAY'), { ask: true })
    expect(result.accounts).toEqual(['BCA', 'GoPay', 'Jago'])
    expect(result.categories).toContain('Food')
    expect(await booked()).toBe(0)
  })

  it('books into the chosen account, then recognises the layout on the next receipt', async () => {
    const token = await anyToken(w.alice, w.personalA)
    const first = await fromScreenshot(db, token, qris('Warung Nasii', 'Egaa, CILAND', 'GOPAY'), {
      ask: true, account: 'BCA', category: 'Food',
    })
    expect(await accountOf(first.id!)).toBe('BCA')

    // Another merchant, another acquirer, another clock: same layout, so no account question.
    const next = await fromScreenshot(db, token, qris('Kopi Kenangan', 'Grand Indonesia', 'OVO', '16.40'), { ask: true })
    expect(next.accounts).toBeUndefined()
    const done = await fromScreenshot(db, token, qris('Kopi Kenangan', 'Grand Indonesia', 'OVO', '16.40'), {
      ask: true, category: 'Food',
    })
    expect(await accountOf(done.id!)).toBe('BCA')
  })

  it('tells layouts apart even when a receipt names another bank', async () => {
    const token = await anyToken(w.alice, w.personalA)
    await fromScreenshot(db, token, qris('Warung Nasii', 'Egaa, CILAND', 'GOPAY'), { account: 'BCA', category: 'Food' })
    const jago = await fromScreenshot(db, token, JAGO, { ask: true })
    expect(jago.accounts).toEqual(['Jago', 'BCA', 'GoPay'])
  })

  it('says already saved for the same screenshot, without asking anything', async () => {
    const token = await anyToken(w.alice, w.personalA)
    const first = await fromScreenshot(db, token, JAGO, { account: 'Jago', category: 'Food' })
    expect(await fromScreenshot(db, token, JAGO, { ask: true })).toMatchObject({ id: first.id, duplicate: true })
  })

  it('treats empty fields as left out, which is how a Shortcut sends unset variables', async () => {
    const token = await anyToken(w.alice, w.personalA)
    await fromScreenshot(db, token, JAGO, { account: 'Jago', category: 'Food' })
    const later = JAGO.replace('09.15', '11.00').replace('Rp 50.000', 'Rp 60.000')
    const result = await fromScreenshot(db, token, later, { ask: true, account: '', category: '' })
    expect(result.message).toBe('Spent Rp 60.000 · BUDI SANTOSO · Food · Jago')
  })

  it('does not mistake another bank\'s similar screen for a learned one', async () => {
    const common = '\nTransaction details\nShare\nStatus\nSuccessful'
    const bca = `S BCA\nRp 25.000\nPayment to\nToko A\nAcquirer\nOVO\nRRN\n123\nDone${common}`
    const gopay = `GoPay\nRp 25.000\nPayment to\nToko B\nAcquirer\nDANA\nRRN\n456\nDone${common}`
    const token = await anyToken(w.alice, w.personalA)
    await fromScreenshot(db, token, bca, { account: 'BCA', category: 'Food' })
    // 8 of 10 lines match, but this receipt names GoPay and not BCA: ask.
    expect((await fromScreenshot(db, token, gopay, { ask: true })).accounts).toEqual(['GoPay', 'BCA', 'Jago'])

    // Teaching GoPay adds a layout rather than overwriting BCA's.
    await fromScreenshot(db, token, gopay, { account: 'GoPay', category: 'Food' })
    const again = await fromScreenshot(db, token, bca.replace('Toko A', 'Toko C').replace('123', '789'), {
      category: 'Food',
    })
    expect(await accountOf(again.id!)).toBe('BCA')
  })

  it('asks when a receipt shares only generic wording with a learned one', async () => {
    const token = await anyToken(w.alice, w.personalA)
    await fromScreenshot(db, token, qris('Warung Nasii', 'Egaa, CILAND', 'GOPAY'), { account: 'BCA', category: 'Food' })
    // 5 of 9 lines match: another app that happens to use the same field names.
    const other = 'Pembayaran\nRp 30.000\nPayment to\nToko Z\nAcquirer\nLinkAja\nRRN\n555\nView Details V\nDone\nBantuan'
    expect((await fromScreenshot(db, token, other, { ask: true })).accounts).toEqual(['BCA', 'GoPay', 'Jago'])
  })

  it('keeps recognising a learned screen that mentions another account\'s name', async () => {
    await addAccount(db, w.alice, w.personalA, 'DANA', 0, '2025-01-01', 'ewallet')
    const token = await anyToken(w.alice, w.personalA)
    // A history screen that never says BCA, while its "Sumber Dana" label contains "Dana".
    const history = (payee: string, amount: string) =>
      `Detail Transaksi\nRp ${amount}\nPenerima\n${payee}\nSumber Dana\nTahapan\nStatus\nBerhasil\nBagikan`
    await fromScreenshot(db, token, history('Toko A', '25.000'), { account: 'BCA', category: 'Food' })
    const again = await fromScreenshot(db, token, history('Toko B', '45.000'), { category: 'Food' })
    expect(await accountOf(again.id!)).toBe('BCA')
  })

  it('books a very long receipt instead of failing on its size', async () => {
    const token = await anyToken(w.alice, w.personalA)
    const filler = Array.from({ length: 120 }, (_, i) => `Line ${String.fromCharCode(97 + (i % 26))}${'x'.repeat(i % 7)} text`).join('\n')
    const result = await fromScreenshot(db, token, `${JAGO}\n${filler}`, { account: 'Jago', category: 'Food' })
    expect(await accountOf(result.id!)).toBe('Jago')
  })

  it('asks only for the account, in words that fit, when the payee is already known', async () => {
    const token = await anyToken(w.alice, w.personalA)
    await fromScreenshot(db, token, JAGO, { account: 'Jago', category: 'Food' })
    await asUser(db, w.alice, (d) => d.query(`delete from public.quick_add_layouts where workspace_id = $1`, [w.personalA]))
    const result = await fromScreenshot(db, token, JAGO.replace('09.15', '12.00'), { ask: true })
    expect(result.categories).toBeUndefined()
    expect(result.message).toBe('Which account paid Rp 50.000 to BUDI SANTOSO?')
  })

  it('says what is missing when the workspace has no active account', async () => {
    await asOperator(db, (d) =>
      d.query(`update public.accounts set archived_at = now() where workspace_id = $1`, [w.personalA]),
    )
    const token = await anyToken(w.alice, w.personalA)
    const error = await expectDenied(() => fromScreenshot(db, token, JAGO, { ask: true }))
    expect(error.message).toMatch(/add an account/i)
  })

  it('asks which account got the money for income', async () => {
    const token = await anyToken(w.alice, w.personalA)
    await quickAdd(db, token, { type: 'income', payee: 'PT MAJU', category: 'Salary', account: 'BCA' })
    const result = await quickAdd(db, token, { type: undefined, payee: 'PT MAJU', ask: true })
    expect(result.message).toBe('Which account got Rp 150.000 from PT MAJU?')
  })

  it('leaves the destination out of the accounts a transfer can come from', async () => {
    const token = await anyToken(w.alice, w.personalA)
    const result = await quickAdd(db, token, { payee: 'GOPAY 0812', to_account: 'GoPay', type: undefined, ask: true })
    expect(result.accounts).toEqual(['BCA', 'Jago'])
  })

  it('needs an account when it cannot ask', async () => {
    const token = await anyToken(w.alice, w.personalA)
    const error = await expectDenied(() => fromScreenshot(db, token, JAGO))
    expect(error.message).toMatch(/which account/i)
  })

  it('only books into accounts of its own workspace', async () => {
    await addAccount(db, w.alice, w.shared, 'Joint', 0)
    const token = await anyToken(w.alice, w.personalA)
    const error = await expectDenied(() => fromScreenshot(db, token, JAGO, { account: 'Joint', category: 'Food' }))
    expect(error.message).toMatch(/No active account named "Joint"/)
  })

  it('keeps single-account tokens to their one account', async () => {
    const bca = await asOperator(db, async (d) =>
      (await d.query<{ id: string }>(`select id from public.accounts where workspace_id = $1 and name = 'BCA'`, [
        w.personalA,
      ])).rows[0]!.id,
    )
    const token = await newToken(db, w.alice, bca)
    const error = await expectDenied(() => fromScreenshot(db, token, JAGO, { account: 'Jago' }))
    expect(error.message).toMatch(/only adds to/i)
    // The same Shortcut works with this token: it sends p_account empty when it never asked.
    const booked = await fromScreenshot(db, token, JAGO, { account: '', category: 'Food' })
    expect(await accountOf(booked.id!)).toBe('BCA')
  })

  it('forgets what it learned when the owner clears it, and only the owner can', async () => {
    const token = await anyToken(w.alice, w.personalA)
    await fromScreenshot(db, token, JAGO, { account: 'Jago', category: 'Food' })
    const seen = (actor: Actor) =>
      asUser(db, actor, async (d) => (await d.query(`select id from public.quick_add_layouts`)).rows.length)
    expect(await seen(w.alice)).toBe(1)
    expect(await seen(w.bob)).toBe(0)

    await asUser(db, w.alice, (d) => d.query(`delete from public.quick_add_layouts where workspace_id = $1`, [w.personalA]))
    const again = await fromScreenshot(db, token, JAGO.replace('09.15', '10.30').replace('Rp 50.000', 'Rp 75.000'), {
      ask: true,
    })
    expect(again.accounts).toBeDefined()
  })

  it('issues one any-account token per person per workspace, only to people who can write', async () => {
    const first = await anyToken(w.alice, w.personalA)
    await anyToken(w.alice, w.personalA)
    const error = await expectDenied(() => fromScreenshot(db, first, JAGO, { account: 'Jago', category: 'Food' }))
    expect(error.message).toMatch(/not valid/i)
    const denied = await expectDenied(() => anyToken(w.vera, w.shared))
    expect(denied.message).toMatch(/can edit/i)
  })
})

