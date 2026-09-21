import { beforeEach, describe, expect, it } from 'vitest'
import { asUser, expectDenied, type Actor, type Db } from './harness'
import {
  addAccount,
  addTransaction,
  balanceOf,
  buildWorld,
  categoryId,
  type World,
} from './fixtures'

const totals = async (db: Db, actor: Actor, ws: string, from: string, to: string) =>
  asUser(db, actor, async (d) =>
    (await d.query<{ income: string; expense: string; net: string; txn_count: number }>(
      `select * from public.report_totals($1, $2, $3)`,
      [ws, from, to],
    )).rows[0]!,
  )

describe('ledger arithmetic', () => {
  let w: World
  let db: Db
  let bank: string
  let cash: string
  let salary: string
  let food: string

  beforeEach(async () => {
    w = await buildWorld()
    db = w.db
    bank = await addAccount(db, w.alice, w.personalA, 'Bank', 1_000_000, '2025-01-01', 'bank')
    cash = await addAccount(db, w.alice, w.personalA, 'Cash', 0, '2025-01-01', 'cash')
    salary = await categoryId(db, w.alice, w.personalA, 'Salary')
    food = await categoryId(db, w.alice, w.personalA, 'Food')
  })

  /** The acceptance case stated in the brief, asserted end to end. */
  it('matches the specified acceptance case exactly', async () => {
    await addTransaction(db, w.alice, {
      workspace: w.personalA, type: 'income', amount: 2_000_000,
      account: bank, category: salary, occurredOn: '2025-03-01',
    })
    await addTransaction(db, w.alice, {
      workspace: w.personalA, type: 'expense', amount: 250_000,
      account: bank, category: food, occurredOn: '2025-03-05',
    })
    await addTransaction(db, w.alice, {
      workspace: w.personalA, type: 'transfer', amount: 100_000,
      account: bank, transferAccount: cash, occurredOn: '2025-03-10',
    })

    expect(await balanceOf(db, w.alice, bank)).toBe('2650000')
    expect(await balanceOf(db, w.alice, cash)).toBe('100000')

    const t = await totals(db, w.alice, w.personalA, '2025-03-01', '2025-03-31')
    expect(t.income).toBe('2000000')
    expect(t.expense).toBe('250000')
    expect(t.net).toBe('1750000')
  })

  it('treats an opening balance as starting funds, not income', async () => {
    const t = await totals(db, w.alice, w.personalA, '2025-01-01', '2025-12-31')
    expect(t.income).toBe('0')
    expect(await balanceOf(db, w.alice, bank)).toBe('1000000')
  })

  it('leaves the workspace total unchanged after a transfer', async () => {
    const before = await workspaceTotal(db, w.alice, w.personalA)
    await addTransaction(db, w.alice, {
      workspace: w.personalA, type: 'transfer', amount: 400_000,
      account: bank, transferAccount: cash,
    })
    expect(await workspaceTotal(db, w.alice, w.personalA)).toBe(before)
  })

  it('never counts a transfer as income or expense', async () => {
    await addTransaction(db, w.alice, {
      workspace: w.personalA, type: 'transfer', amount: 400_000,
      account: bank, transferAccount: cash,
    })
    const t = await totals(db, w.alice, w.personalA, '2025-01-01', '2025-12-31')
    expect(t.income).toBe('0')
    expect(t.expense).toBe('0')
  })

  it('refuses a transfer to the same account', async () => {
    const error = await expectDenied(() =>
      addTransaction(db, w.alice, {
        workspace: w.personalA, type: 'transfer', amount: 1000,
        account: bank, transferAccount: bank,
      }),
    )
    expect(error.message).toMatch(/transactions_shape/i)
  })

  it('restores balances when a transaction is deleted', async () => {
    const id = await addTransaction(db, w.alice, {
      workspace: w.personalA, type: 'expense', amount: 250_000,
      account: bank, category: food,
    })
    expect(await balanceOf(db, w.alice, bank)).toBe('750000')

    await asUser(db, w.alice, (d) =>
      d.query(`delete from public.transactions where id = $1`, [id]),
    )
    expect(await balanceOf(db, w.alice, bank)).toBe('1000000')

    const t = await totals(db, w.alice, w.personalA, '2025-01-01', '2025-12-31')
    expect(t.expense).toBe('0')
  })

  it('updates every affected total when a transaction is edited', async () => {
    const id = await addTransaction(db, w.alice, {
      workspace: w.personalA, type: 'expense', amount: 250_000,
      account: bank, category: food, occurredOn: '2025-03-05',
    })
    await asUser(db, w.alice, (d) =>
      d.query(`update public.transactions set amount = 400000 where id = $1`, [id]),
    )
    expect(await balanceOf(db, w.alice, bank)).toBe('600000')

    const t = await totals(db, w.alice, w.personalA, '2025-03-01', '2025-03-31')
    expect(t.expense).toBe('400000')
  })

  it('moves a transaction between accounts coherently', async () => {
    const id = await addTransaction(db, w.alice, {
      workspace: w.personalA, type: 'expense', amount: 100_000,
      account: bank, category: food,
    })
    await asUser(db, w.alice, (d) =>
      d.query(`update public.transactions set account_id = $1 where id = $2`, [cash, id]),
    )
    expect(await balanceOf(db, w.alice, bank)).toBe('1000000')
    expect(await balanceOf(db, w.alice, cash)).toBe('-100000')
  })

  it('refuses a transaction dated before the account opened', async () => {
    const error = await expectDenied(() =>
      addTransaction(db, w.alice, {
        workspace: w.personalA, type: 'expense', amount: 1000,
        account: bank, category: food, occurredOn: '2024-12-31',
      }),
    )
    expect(error.message).toMatch(/before .* opened on/i)
  })

  it('refuses a zero or negative amount', async () => {
    for (const amount of [0, -5000]) {
      const error = await expectDenied(() =>
        addTransaction(db, w.alice, {
          workspace: w.personalA, type: 'expense', amount,
          account: bank, category: food,
        }),
      )
      expect(error.message).toMatch(/violates check constraint/i)
    }
  })

  it('refuses an amount beyond the supported range', async () => {
    const error = await expectDenied(() =>
      addTransaction(db, w.alice, {
        workspace: w.personalA, type: 'expense', amount: 2_000_000_000_000_000,
        account: bank, category: food,
      }),
    )
    expect(error.message).toMatch(/money_amount|check constraint/i)
  })

  it('collapses a double submit onto one row', async () => {
    const requestId = '11111111-1111-4111-8111-111111111111'
    await addTransaction(db, w.alice, {
      workspace: w.personalA, type: 'expense', amount: 50_000,
      account: bank, category: food, clientRequestId: requestId,
    })
    const error = await expectDenied(() =>
      addTransaction(db, w.alice, {
        workspace: w.personalA, type: 'expense', amount: 50_000,
        account: bank, category: food, clientRequestId: requestId,
      }),
    )
    expect(error.message).toMatch(/duplicate key|client_request_id/i)
    expect(await balanceOf(db, w.alice, bank)).toBe('950000')
  })

  it('keeps archived accounts in historical balances', async () => {
    await addTransaction(db, w.alice, {
      workspace: w.personalA, type: 'expense', amount: 200_000,
      account: bank, category: food,
    })
    await asUser(db, w.alice, (d) =>
      d.query(`update public.accounts set archived_at = now() where id = $1`, [bank]),
    )
    expect(await balanceOf(db, w.alice, bank)).toBe('800000')
    const t = await totals(db, w.alice, w.personalA, '2025-01-01', '2025-12-31')
    expect(t.expense).toBe('200000')
  })

  it('summarises every matching record, not just one page', async () => {
    for (let i = 0; i < 120; i++) {
      await addTransaction(db, w.alice, {
        workspace: w.personalA, type: 'expense', amount: 1_000,
        account: bank, category: food, occurredOn: '2025-04-01',
      })
    }
    const t = await totals(db, w.alice, w.personalA, '2025-04-01', '2025-04-30')
    expect(t.txn_count).toBe(120)
    expect(t.expense).toBe('120000')
  })

  describe('month boundaries', () => {
    it('counts the first and last day of the month and excludes neighbours', async () => {
      for (const date of ['2025-02-28', '2025-03-01', '2025-03-31', '2025-04-01']) {
        await addTransaction(db, w.alice, {
          workspace: w.personalA, type: 'expense', amount: 10_000,
          account: bank, category: food, occurredOn: date,
        })
      }
      const march = await totals(db, w.alice, w.personalA, '2025-03-01', '2025-03-31')
      expect(march.expense).toBe('20000')
      expect(march.txn_count).toBe(2)
    })
  })

  describe('budgets', () => {
    it('counts only expenses in the budgeted month', async () => {
      await asUser(db, w.alice, (d) =>
        d.query(
          `insert into public.budgets (workspace_id, category_id, month, amount, created_by)
           values ($1, $2, '2025-03-01', 500000, $3)`,
          [w.personalA, food, w.alice.id],
        ),
      )
      await addTransaction(db, w.alice, {
        workspace: w.personalA, type: 'expense', amount: 120_000,
        account: bank, category: food, occurredOn: '2025-03-15',
      })
      await addTransaction(db, w.alice, {
        workspace: w.personalA, type: 'expense', amount: 999_000,
        account: bank, category: food, occurredOn: '2025-04-15',
      })
      await addTransaction(db, w.alice, {
        workspace: w.personalA, type: 'transfer', amount: 300_000,
        account: bank, transferAccount: cash, occurredOn: '2025-03-16',
      })

      const rows = await asUser(db, w.alice, async (d) =>
        (await d.query<{ amount: string; spent: string }>(
          `select * from public.budget_progress($1, '2025-03-01')`,
          [w.personalA],
        )).rows,
      )
      expect(rows).toHaveLength(1)
      expect(rows[0]!.amount).toBe('500000')
      expect(rows[0]!.spent).toBe('120000')
    })

    it('refuses a budget on an income category', async () => {
      const error = await expectDenied(() =>
        asUser(db, w.alice, (d) =>
          d.query(
            `insert into public.budgets (workspace_id, category_id, month, amount, created_by)
             values ($1, $2, '2025-03-01', 500000, $3)`,
            [w.personalA, salary, w.alice.id],
          ),
        ),
      )
      expect(error.message).toMatch(/foreign key|violates/i)
    })

    it('refuses a budget dated mid-month', async () => {
      const error = await expectDenied(() =>
        asUser(db, w.alice, (d) =>
          d.query(
            `insert into public.budgets (workspace_id, category_id, month, amount, created_by)
             values ($1, $2, '2025-03-15', 500000, $3)`,
            [w.personalA, food, w.alice.id],
          ),
        ),
      )
      expect(error.message).toMatch(/check constraint/i)
    })

    it('copies the previous month without overwriting existing budgets', async () => {
      const transport = await categoryId(db, w.alice, w.personalA, 'Transport')
      await asUser(db, w.alice, (d) =>
        d.query(
          `insert into public.budgets (workspace_id, category_id, month, amount, created_by)
           values ($1, $2, '2025-03-01', 500000, $4),
                  ($1, $3, '2025-03-01', 200000, $4),
                  ($1, $2, '2025-04-01', 111000, $4)`,
          [w.personalA, food, transport, w.alice.id],
        ),
      )
      const copied = await asUser(db, w.alice, async (d) =>
        (await d.query<{ copy_budgets: number }>(
          `select public.copy_budgets($1, '2025-03-01', '2025-04-01')`,
          [w.personalA],
        )).rows[0]!.copy_budgets,
      )
      expect(copied).toBe(1)

      const rows = await asUser(db, w.alice, async (d) =>
        (await d.query<{ category_name: string; amount: string }>(
          `select * from public.budget_progress($1, '2025-04-01')`,
          [w.personalA],
        )).rows,
      )
      expect(Object.fromEntries(rows.map((r) => [r.category_name, r.amount]))).toEqual({
        Food: '111000',
        Transport: '200000',
      })
    })

    it('refuses budget edits from a viewer', async () => {
      const error = await expectDenied(() =>
        asUser(db, w.vera, (d) =>
          d.query(`select public.copy_budgets($1, '2025-03-01', '2025-04-01')`, [w.shared]),
        ),
      )
      expect(error.message).toMatch(/permission to edit/i)
    })
  })

  describe('concurrent edits', () => {
    it('lets the second writer fail instead of silently overwriting', async () => {
      const id = await addTransaction(db, w.alice, {
        workspace: w.personalA, type: 'expense', amount: 100_000,
        account: bank, category: food,
      })
      const seen = await asUser(db, w.alice, async (d) =>
        (await d.query<{ updated_at: Date }>(
          `select updated_at from public.transactions where id = $1`,
          [id],
        )).rows[0]!.updated_at,
      )

      // First writer wins using the version it read.
      const first = await asUser(db, w.alice, async (d) =>
        (await d.query(
          `update public.transactions set amount = 200000
            where id = $1 and updated_at = $2 returning id`,
          [id, seen],
        )).rows,
      )
      expect(first).toHaveLength(1)

      // Second writer holds a stale version and matches nothing.
      const second = await asUser(db, w.alice, async (d) =>
        (await d.query(
          `update public.transactions set amount = 300000
            where id = $1 and updated_at = $2 returning id`,
          [id, seen],
        )).rows,
      )
      expect(second).toHaveLength(0)

      expect(await balanceOf(db, w.alice, bank)).toBe('800000')
    })
  })

  describe('audit trail', () => {
    it('records creation, edit and deletion', async () => {
      const id = await addTransaction(db, w.alice, {
        workspace: w.personalA, type: 'expense', amount: 10_000,
        account: bank, category: food,
      })
      await asUser(db, w.alice, (d) =>
        d.query(`update public.transactions set note = 'edited' where id = $1`, [id]),
      )
      await asUser(db, w.alice, (d) =>
        d.query(`delete from public.transactions where id = $1`, [id]),
      )

      const events = await asUser(db, w.alice, async (d) =>
        (await d.query<{ action: string; actor_id: string }>(
          `select action, actor_id from public.audit_events
            where entity_id = $1 order by id`,
          [id],
        )).rows,
      )
      expect(events.map((e) => e.action)).toEqual(['insert', 'update', 'delete'])
      expect(events.every((e) => e.actor_id === w.alice.id)).toBe(true)
    })
  })
})

async function workspaceTotal(db: Db, actor: Actor, workspace: string): Promise<string> {
  return asUser(db, actor, async (d) =>
    (await d.query<{ total: string }>(
      `select coalesce(sum(balance::numeric), 0)::text as total
         from public.account_balances where workspace_id = $1`,
      [workspace],
    )).rows[0]!.total,
  )
}
