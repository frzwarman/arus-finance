import { beforeAll, describe, expect, it } from 'vitest'
import { asUser, createUser, expectDenied, type Actor, type Db } from './harness'
import { addAccount, buildWorld, categoryId, type World } from './fixtures'

/**
 * These tests speak SQL directly as the `authenticated` role -- exactly what an
 * attacker with the (public) anon key and a valid session can do. Nothing here
 * goes through React, so passing means the rules hold against raw API calls,
 * not merely that buttons are hidden.
 */
describe('database authorization', () => {
  let w: World
  let db: Db

  beforeAll(async () => {
    w = await buildWorld()
    db = w.db
  })

  describe('open sign-up', () => {
    it('gives a signed-in stranger their own personal workspace and nothing else', async () => {
      const rows = await asUser(db, w.carol, async (d) =>
        (await d.query<{ id: string; kind: string; created_by: string }>(
          `select id, kind, created_by from public.workspaces`,
        )).rows,
      )
      expect(rows).toHaveLength(1)
      expect(rows[0]).toMatchObject({ kind: 'personal', created_by: w.carol.id })
      expect(rows.map((r) => r.id)).not.toContain(w.personalA)
      expect(rows.map((r) => r.id)).not.toContain(w.personalB)
      expect(rows.map((r) => r.id)).not.toContain(w.shared)
    })

    it('reports approved:true to an uninvited verified user', async () => {
      const result = await asUser(db, w.carol, async (d) =>
        (await d.query<{ bootstrap_me: { approved: boolean } }>(
          `select public.bootstrap_me()`,
        )).rows[0]!.bootstrap_me,
      )
      expect(result.approved).toBe(true)
    })

    it("still cannot read anyone else's data", async () => {
      const account = await addAccount(db, w.alice, w.shared, 'Household Bank', 100_000)
      const seen = await asUser(db, w.carol, async (d) => ({
        accounts: (await d.query(`select id from public.accounts where id = $1`, [account])).rows,
        transactions: (await d.query(
          `select id from public.transactions where workspace_id = any($1::uuid[])`,
          [[w.personalA, w.personalB, w.shared]],
        )).rows,
        categories: (await d.query(
          `select id from public.categories where workspace_id = any($1::uuid[])`,
          [[w.personalA, w.personalB, w.shared]],
        )).rows,
        members: (await d.query(
          `select user_id from public.workspace_members where user_id <> $1`,
          [w.carol.id],
        )).rows,
      }))
      expect(seen).toEqual({ accounts: [], transactions: [], categories: [], members: [] })
    })

    it('lets a verified user open a shared workspace they alone own', async () => {
      const id = await asUser(db, w.carol, async (d) =>
        (await d.query<{ create_shared_workspace: string }>(
          `select public.create_shared_workspace('Carol Co')`,
        )).rows[0]!.create_shared_workspace,
      )
      const members = await asUser(db, w.alice, async (d) =>
        (await d.query(`select user_id from public.workspace_members where workspace_id = $1`, [
          id,
        ])).rows,
      )
      expect(members).toHaveLength(0)
    })

    it('gives approved users exactly one personal workspace', async () => {
      const rows = await asUser(db, w.alice, async (d) =>
        (await d.query(`select id from public.workspaces where kind = 'personal'`)).rows,
      )
      expect(rows).toHaveLength(1)
    })
  })

  describe('unverified sign-in', () => {
    let gina: Actor
    const asUnverified = <T>(fn: (d: Db) => Promise<T>) =>
      asUser(db, gina, fn, { email_verified: false })

    beforeAll(async () => {
      gina = { id: await createUser(db, 'gina@example.test'), email: 'gina@example.test' }
    })

    it('reports approved:false and creates no workspace', async () => {
      const result = await asUnverified(async (d) =>
        (await d.query<{ bootstrap_me: { approved: boolean } }>(
          `select public.bootstrap_me()`,
        )).rows[0]!.bootstrap_me,
      )
      expect(result.approved).toBe(false)
      const rows = await asUnverified(async (d) =>
        (await d.query(`select id from public.workspaces`)).rows,
      )
      expect(rows).toHaveLength(0)
    })

    it('refuses to let them create a shared workspace', async () => {
      const error = await expectDenied(() =>
        asUnverified((d) => d.query(`select public.create_shared_workspace('Gina Co')`)),
      )
      expect(error.message).toMatch(/Access not granted/i)
    })
  })

  describe('personal workspace isolation', () => {
    it("hides Bob's personal workspace from Alice", async () => {
      const rows = await asUser(db, w.alice, async (d) =>
        (await d.query(`select id from public.workspaces where id = $1`, [w.personalB])).rows,
      )
      expect(rows).toHaveLength(0)
    })

    it("hides Bob's personal transactions from Alice", async () => {
      const account = await addAccount(db, w.bob, w.personalB, 'Bob Bank', 500_000)
      const salary = await categoryId(db, w.bob, w.personalB, 'Salary')
      await asUser(db, w.bob, (d) =>
        d.query(
          `insert into public.transactions
             (workspace_id, type, amount, occurred_on, account_id, category_id,
              client_request_id, created_by)
           values ($1, 'income', 111, '2025-03-01', $2, $3, gen_random_uuid(), $4)`,
          [w.personalB, account, salary, w.bob.id],
        ),
      )

      const seen = await asUser(db, w.alice, async (d) =>
        (await d.query(`select id from public.transactions where workspace_id = $1`, [
          w.personalB,
        ])).rows,
      )
      expect(seen).toHaveLength(0)
    })

    it("refuses to let Alice write into Bob's personal workspace", async () => {
      const error = await expectDenied(() =>
        asUser(db, w.alice, (d) =>
          d.query(
            `insert into public.accounts
               (workspace_id, name, type, opening_balance, opening_date, created_by)
             values ($1, 'Sneaky', 'bank', 0, '2025-01-01', $2)`,
            [w.personalB, w.alice.id],
          ),
        ),
      )
      expect(error.message).toMatch(/row-level security/i)
    })
  })

  describe('roles in a shared workspace', () => {
    it('lets an editor create transactions', async () => {
      const account = await addAccount(db, w.bob, w.shared, 'Shared Bank', 0)
      const category = await categoryId(db, w.bob, w.shared, 'Food')
      const rows = await asUser(db, w.bob, async (d) =>
        (await d.query(
          `insert into public.transactions
             (workspace_id, type, amount, occurred_on, account_id, category_id,
              client_request_id, created_by)
           values ($1, 'expense', 25000, '2025-03-02', $2, $3, gen_random_uuid(), $4)
           returning id`,
          [w.shared, account, category, w.bob.id],
        )).rows,
      )
      expect(rows).toHaveLength(1)
    })

    it('lets a viewer read but not write', async () => {
      const visible = await asUser(db, w.vera, async (d) =>
        (await d.query(`select id from public.transactions where workspace_id = $1`, [
          w.shared,
        ])).rows,
      )
      expect(visible.length).toBeGreaterThan(0)

      const account = (
        await asUser(db, w.vera, async (d) =>
          (await d.query<{ id: string }>(
            `select id from public.accounts where workspace_id = $1 limit 1`,
            [w.shared],
          )).rows,
        )
      )[0]!.id

      const error = await expectDenied(() =>
        asUser(db, w.vera, (d) =>
          d.query(
            `insert into public.transactions
               (workspace_id, type, amount, occurred_on, account_id, category_id,
                client_request_id, created_by)
             values ($1, 'expense', 1, '2025-03-03', $2,
                     (select id from public.categories
                       where workspace_id = $1 and kind = 'expense' limit 1),
                     gen_random_uuid(), $3)`,
            [w.shared, account, w.vera.id],
          ),
        ),
      )
      expect(error.message).toMatch(/row-level security/i)
    })

    it('refuses to let a viewer delete a transaction', async () => {
      const before = await asUser(db, w.vera, async (d) =>
        (await d.query(`select id from public.transactions where workspace_id = $1`, [
          w.shared,
        ])).rows,
      )
      await asUser(db, w.vera, (d) =>
        d.query(`delete from public.transactions where workspace_id = $1`, [w.shared]),
      )
      const after = await asUser(db, w.vera, async (d) =>
        (await d.query(`select id from public.transactions where workspace_id = $1`, [
          w.shared,
        ])).rows,
      )
      // DELETE with no matching policy removes nothing rather than erroring.
      expect(after).toHaveLength(before.length)
    })

    it("shows members each other's rows, so the app has to ask for its own", async () => {
      const roles = (filter: string) =>
        asUser(db, w.vera, async (d) =>
          (await d.query<{ role: string }>(
            `select role from public.workspace_members
              where workspace_id = $1 and user_id::text like $2 order by created_at`,
            [w.shared, filter],
          )).rows.map((r) => r.role),
        )
      expect(await roles('%')).toEqual(['owner', 'editor', 'viewer'])
      expect(await roles(w.vera.id)).toEqual(['viewer'])
    })

    it('refuses to let an editor change membership roles', async () => {
      await asUser(db, w.bob, (d) =>
        d.query(
          `update public.workspace_members set role = 'owner'
            where workspace_id = $1 and user_id = $2`,
          [w.shared, w.bob.id],
        ),
      )
      const role = await asUser(db, w.bob, async (d) =>
        (await d.query<{ role: string }>(
          `select role from public.workspace_members where workspace_id = $1 and user_id = $2`,
          [w.shared, w.bob.id],
        )).rows[0]!.role,
      )
      expect(role).toBe('editor')
    })

    it('refuses to let an editor invite people', async () => {
      const error = await expectDenied(() =>
        asUser(db, w.bob, (d) =>
          d.query(`select public.create_invitation($1, 'x@example.test', 'owner')`, [w.shared]),
        ),
      )
      expect(error.message).toMatch(/owner can invite/i)
    })
  })

  describe('removed members', () => {
    it('cuts off database access, not just navigation', async () => {
      const rows = await asUser(db, w.dana, async (d) =>
        (await d.query(`select id from public.transactions where workspace_id = $1`, [
          w.shared,
        ])).rows,
      )
      expect(rows).toHaveLength(0)
    })

    it('refuses writes from a removed member', async () => {
      const error = await expectDenied(() =>
        asUser(db, w.dana, (d) =>
          d.query(
            `insert into public.accounts
               (workspace_id, name, type, opening_balance, opening_date, created_by)
             values ($1, 'Back Door', 'cash', 0, '2025-01-01', $2)`,
            [w.shared, w.dana.id],
          ),
        ),
      )
      expect(error.message).toMatch(/row-level security/i)
    })
  })

  describe('forged writes', () => {
    it('refuses to let a user attribute a record to someone else', async () => {
      const error = await expectDenied(() =>
        asUser(db, w.bob, (d) =>
          d.query(
            `insert into public.accounts
               (workspace_id, name, type, opening_balance, opening_date, created_by)
             values ($1, 'Impersonated', 'cash', 0, '2025-01-01', $2)`,
            [w.shared, w.alice.id],
          ),
        ),
      )
      expect(error.message).toMatch(/row-level security/i)
    })

    it('refuses to move a record into another workspace', async () => {
      const account = await addAccount(db, w.alice, w.shared, 'Movable', 0)
      const error = await expectDenied(() =>
        asUser(db, w.alice, (d) =>
          d.query(`update public.accounts set workspace_id = $1 where id = $2`, [
            w.personalA,
            account,
          ]),
        ),
      )
      expect(error.message).toMatch(/immutable/i)
    })

    it('refuses to rewrite created_by on an existing record', async () => {
      const account = await addAccount(db, w.alice, w.shared, 'Provenance', 0)
      const error = await expectDenied(() =>
        asUser(db, w.alice, (d) =>
          d.query(`update public.accounts set created_by = $1 where id = $2`, [
            w.bob.id,
            account,
          ]),
        ),
      )
      expect(error.message).toMatch(/immutable/i)
    })

    it('refuses a transaction that references another workspace account', async () => {
      const foreign = await addAccount(db, w.alice, w.personalA, 'Alice Only', 0)
      const category = await categoryId(db, w.alice, w.shared, 'Food')
      const error = await expectDenied(() =>
        asUser(db, w.alice, (d) =>
          d.query(
            `insert into public.transactions
               (workspace_id, type, amount, occurred_on, account_id, category_id,
                client_request_id, created_by)
             values ($1, 'expense', 1000, '2025-03-04', $2, $3, gen_random_uuid(), $4)`,
            [w.shared, foreign, category, w.alice.id],
          ),
        ),
      )
      expect(error.message).toMatch(/foreign key|violates/i)
    })

    it('refuses an income transaction filed under an expense category', async () => {
      const account = await addAccount(db, w.alice, w.shared, 'Kind Check', 0)
      const expenseCategory = await categoryId(db, w.alice, w.shared, 'Food')
      const error = await expectDenied(() =>
        asUser(db, w.alice, (d) =>
          d.query(
            `insert into public.transactions
               (workspace_id, type, amount, occurred_on, account_id, category_id,
                client_request_id, created_by)
             values ($1, 'income', 1000, '2025-03-04', $2, $3, gen_random_uuid(), $4)`,
            [w.shared, account, expenseCategory, w.alice.id],
          ),
        ),
      )
      expect(error.message).toMatch(/foreign key|violates/i)
    })

    it('cannot read or write the approval allowlist through the API', async () => {
      const error = await expectDenied(() =>
        asUser(db, w.alice, (d) => d.query(`select * from public.approved_emails`)),
      )
      expect(error.message).toMatch(/permission denied/i)
    })

    it('cannot forge an audit event', async () => {
      const error = await expectDenied(() =>
        asUser(db, w.alice, (d) =>
          d.query(
            `insert into public.audit_events
               (workspace_id, actor_id, entity_type, entity_id, action)
             values ($1, $2, 'transactions', gen_random_uuid(), 'delete')`,
            [w.shared, w.bob.id],
          ),
        ),
      )
      expect(error.message).toMatch(/permission denied|row-level security/i)
    })

    it('cannot delete audit history', async () => {
      const error = await expectDenied(() =>
        asUser(db, w.alice, (d) =>
          d.query(`delete from public.audit_events where workspace_id = $1`, [w.shared]),
        ),
      )
      expect(error.message).toMatch(/permission denied/i)
    })
  })

  describe('aggregate functions respect the same rules', () => {
    it('refuses to total another workspace for a non-member', async () => {
      const error = await expectDenied(() =>
        asUser(db, w.carol, (d) =>
          d.query(`select * from public.report_totals($1, '2025-01-01', '2025-12-31')`, [
            w.shared,
          ]),
        ),
      )
      expect(error.message).toMatch(/do not have access/i)
    })

    it('returns nothing from the balances view for a non-member', async () => {
      const rows = await asUser(db, w.carol, async (d) =>
        (await d.query(`select * from public.account_balances`)).rows,
      )
      expect(rows).toHaveLength(0)
    })
  })
})
