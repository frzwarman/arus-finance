import { asOperator, asUser, createDb, createUser, type Actor, type Db } from './harness'

export type World = {
  db: Db
  alice: Actor // approved; owner of shared workspace
  bob: Actor // approved; editor in shared workspace
  vera: Actor // approved; viewer in shared workspace
  dana: Actor // was an editor, then removed
  carol: Actor // signed in, never invited
  personalA: string
  personalB: string
  shared: string
}

const q = async <T>(db: Db, sql: string, params: unknown[] = []) =>
  (await db.query<T>(sql, params)).rows

/**
 * Builds the cast the security tests need: two people with private personal
 * workspaces, one shared workspace covering all three roles, one person who
 * signed in but was never invited, and one who was a member and got removed.
 */
export async function buildWorld(): Promise<World> {
  const db = await createDb()

  const mk = async (email: string): Promise<Actor> => ({
    id: await createUser(db, email),
    email,
  })

  const alice = await mk('alice@example.test')
  const bob = await mk('bob@example.test')
  const vera = await mk('vera@example.test')
  const dana = await mk('dana@example.test')
  const carol = await mk('carol@example.test')

  // The operator allowlists only Alice and Bob. Everyone else must arrive
  // through an invitation -- or not at all.
  await asOperator(db, (d) =>
    d.exec(`insert into public.approved_emails (email) values
      ('alice@example.test'), ('bob@example.test');`),
  )

  await asUser(db, alice, (d) => d.query('select public.bootstrap_me()'))
  await asUser(db, bob, (d) => d.query('select public.bootstrap_me()'))
  await asUser(db, carol, (d) => d.query('select public.bootstrap_me()'))

  const personalA = (
    await q<{ id: string }>(
      db,
      `select id from public.workspaces where created_by = $1 and kind = 'personal'`,
      [alice.id],
    )
  )[0]!.id
  const personalB = (
    await q<{ id: string }>(
      db,
      `select id from public.workspaces where created_by = $1 and kind = 'personal'`,
      [bob.id],
    )
  )[0]!.id

  const shared = await asUser(db, alice, async (d) => {
    const rows = await q<{ create_shared_workspace: string }>(
      d,
      `select public.create_shared_workspace('Household')`,
    )
    return rows[0]!.create_shared_workspace
  })

  await invite(db, alice, shared, bob, 'editor')
  await invite(db, alice, shared, vera, 'viewer')
  await invite(db, alice, shared, dana, 'editor')

  // Dana is then removed -- her database access must go with her.
  await asUser(db, alice, (d) =>
    d.query(`delete from public.workspace_members where workspace_id = $1 and user_id = $2`, [
      shared,
      dana.id,
    ]),
  )

  return { db, alice, bob, vera, dana, carol, personalA, personalB, shared }
}

export async function invite(
  db: Db,
  owner: Actor,
  workspace: string,
  invitee: Actor,
  role: 'owner' | 'editor' | 'viewer',
): Promise<string> {
  const token = await asUser(db, owner, async (d) => {
    const rows = await q<{ create_invitation: { token: string } }>(
      d,
      `select public.create_invitation($1, $2, $3::app.member_role)`,
      [workspace, invitee.email, role],
    )
    return rows[0]!.create_invitation.token
  })
  await asUser(db, invitee, (d) =>
    d.query(`select public.accept_invitation($1)`, [token]),
  )
  return token
}

/** Creates an account and returns its id. */
export async function addAccount(
  db: Db,
  actor: Actor,
  workspace: string,
  name: string,
  opening: number,
  openingDate = '2025-01-01',
  type = 'bank',
): Promise<string> {
  return asUser(db, actor, async (d) => {
    const rows = await q<{ id: string }>(
      d,
      `insert into public.accounts
         (workspace_id, name, type, opening_balance, opening_date, created_by)
       values ($1, $2, $3::app.account_type, $4, $5, $6) returning id`,
      [workspace, name, type, opening, openingDate, actor.id],
    )
    return rows[0]!.id
  })
}

export async function categoryId(
  db: Db,
  actor: Actor,
  workspace: string,
  name: string,
): Promise<string> {
  return asUser(db, actor, async (d) => {
    const rows = await q<{ id: string }>(
      d,
      `select id from public.categories where workspace_id = $1 and name = $2`,
      [workspace, name],
    )
    return rows[0]!.id
  })
}

export async function addTransaction(
  db: Db,
  actor: Actor,
  row: {
    workspace: string
    type: 'income' | 'expense' | 'transfer'
    amount: number
    account: string
    transferAccount?: string | null
    category?: string | null
    occurredOn?: string
    payee?: string | null
    note?: string | null
    clientRequestId?: string
  },
): Promise<string> {
  return asUser(db, actor, async (d) => {
    const rows = await q<{ id: string }>(
      d,
      `insert into public.transactions
         (workspace_id, type, amount, occurred_on, account_id,
          transfer_account_id, category_id, payee, note, client_request_id, created_by)
       values ($1, $2::app.transaction_type, $3, $4, $5, $6, $7, $8, $9,
               coalesce($10::uuid, gen_random_uuid()), $11)
       returning id`,
      [
        row.workspace,
        row.type,
        row.amount,
        row.occurredOn ?? '2025-03-10',
        row.account,
        row.transferAccount ?? null,
        row.category ?? null,
        row.payee ?? null,
        row.note ?? null,
        row.clientRequestId ?? null,
        actor.id,
      ],
    )
    return rows[0]!.id
  })
}

export async function balanceOf(db: Db, actor: Actor, account: string): Promise<string> {
  return asUser(db, actor, async (d) => {
    const rows = await q<{ balance: string }>(
      d,
      `select balance from public.account_balances where account_id = $1`,
      [account],
    )
    return rows[0]!.balance
  })
}
