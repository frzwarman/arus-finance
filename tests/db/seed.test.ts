import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { asUser, createDb, type Db } from './harness'

/**
 * seed.sql is demo data, but it is still SQL that must survive every
 * constraint in the schema -- and the balances it produces are the easiest
 * end-to-end check that the ledger view agrees with the rows.
 */
let db: Db

beforeAll(async () => {
  db = await createDb()
  await db.exec(readFileSync(join(process.cwd(), 'supabase', 'seed.sql'), 'utf8'))
}, 60_000)

const rina = { id: '11111111-1111-4111-8111-111111111111', email: 'rina@demo.invalid' }

describe('seed.sql', () => {
  it('is idempotent', async () => {
    await db.exec(readFileSync(join(process.cwd(), 'supabase', 'seed.sql'), 'utf8'))
    const { rows } = await db.query<{ n: string }>('select count(*)::text n from auth.users')
    expect(rows[0]!.n).toBe('2')
  })

  it('gives the demo owner a personal and a shared workspace', async () => {
    const rows = await asUser(db, rina, async (d) =>
      (await d.query<{ name: string; kind: string }>(
        'select name, kind from public.workspaces order by kind',
      )).rows,
    )
    expect(rows.map((r) => r.kind)).toEqual(['personal', 'shared'])
  })

  it('derives balances that match the seeded ledger', async () => {
    const rows = await asUser(db, rina, async (d) =>
      (await d.query<{ name: string; balance: string }>(
        `select a.name, b.balance::text as balance
           from public.account_balances b
           join public.accounts a on a.id = b.account_id
           join public.workspaces w on w.id = a.workspace_id
          where w.kind = 'shared'
          order by a.name`,
      )).rows,
    )
    const byName = Object.fromEntries(rows.map((r) => [r.name, r.balance]))
    // BCA: 12.500.000 + 14.000.000 - 185.000 - 1.000.000 (transfer out)
    expect(byName['BCA']).toBe('25315000')
    // Cash: 450.000 + 1.000.000 (transfer in) - 320.000
    expect(byName['Cash']).toBe('1130000')
    // GoPay: 200.000 - 62.000
    expect(byName['GoPay']).toBe('138000')
  })
})
