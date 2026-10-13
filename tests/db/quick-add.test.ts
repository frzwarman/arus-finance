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

/** A booking has id/duplicate; an ask (p_ask) has categories instead. */
type QuickAddResult = { id?: string; duplicate?: boolean; message: string; categories?: string[] }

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
        message: 'What was Rp 152.500 to KOPI KENANGAN for?',
        categories: ['Bills', 'Entertainment', 'Food', 'Health', 'Other', 'Shopping', 'Transport'],
      })
      expect(await booked()).toBe(0)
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
        'PT ABC CORP 2\nTotal Rp10.000,-\n31/02/2026',
        { amount: '10000', payee: null, occurred_on: null },
      ],
    ]
    for (const [text, expected] of cases) expect(await parse(db, text)).toEqual(expected)
  })
})
