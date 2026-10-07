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

const quickAdd = (db: Db, token: string, args: Record<string, unknown> = {}) =>
  asAnon(db, async (d) =>
    (await d.query<{ r: { id: string; message: string } }>(
      `select public.quick_add(p_token => $1, p_amount => $2, p_payee => $3,
         p_category => $4, p_type => coalesce($5, 'expense'), p_occurred_on => $6::date) as r`,
      [token, args.amount ?? 150_000, args.payee ?? null, args.category ?? null,
       args.type ?? null, args.date ?? '2025-03-10'],
    )).rows[0]!.r,
  )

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
    expect(result.message).toBe('Spent Rp 150.000 · BCA')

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
})
