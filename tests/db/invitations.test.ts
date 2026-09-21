import { beforeEach, describe, expect, it } from 'vitest'
import { asUser, createUser, expectDenied, type Actor, type Db } from './harness'
import { buildWorld, type World } from './fixtures'

const newInvite = async (
  db: Db,
  owner: Actor,
  workspace: string,
  email: string,
  role: 'owner' | 'editor' | 'viewer' = 'editor',
  ttlHours = 168,
) =>
  asUser(db, owner, async (d) =>
    (await d.query<{ create_invitation: { id: string; token: string } }>(
      `select public.create_invitation($1, $2, $3::app.member_role, $4)`,
      [workspace, email, role, ttlHours],
    )).rows[0]!.create_invitation,
  )

describe('invitations', () => {
  let w: World
  let db: Db
  let frank: Actor

  beforeEach(async () => {
    w = await buildWorld()
    db = w.db
    frank = { id: await createUser(db, 'frank@example.test'), email: 'frank@example.test' }
  })

  it('admits an invited person and gives them a personal workspace too', async () => {
    const { token } = await newInvite(db, w.alice, w.shared, frank.email, 'editor')
    await asUser(db, frank, (d) => d.query(`select public.accept_invitation($1)`, [token]))

    const workspaces = await asUser(db, frank, async (d) =>
      (await d.query<{ kind: string }>(`select kind from public.workspaces order by kind`)).rows,
    )
    expect(workspaces.map((r) => r.kind)).toEqual(['personal', 'shared'])
  })

  it('refuses to let someone accept an invitation issued to another address', async () => {
    const { token } = await newInvite(db, w.alice, w.shared, 'someone-else@example.test')
    const error = await expectDenied(() =>
      asUser(db, frank, (d) => d.query(`select public.accept_invitation($1)`, [token])),
    )
    expect(error.message).toMatch(/different email address/i)
  })

  it('is single-use', async () => {
    const { token } = await newInvite(db, w.alice, w.shared, frank.email)
    await asUser(db, frank, (d) => d.query(`select public.accept_invitation($1)`, [token]))

    const error = await expectDenied(() =>
      asUser(db, frank, (d) => d.query(`select public.accept_invitation($1)`, [token])),
    )
    expect(error.message).toMatch(/already been used/i)
  })

  it('refuses an expired invitation', async () => {
    const { id, token } = await newInvite(db, w.alice, w.shared, frank.email)
    await db.exec(
      `update public.invitations set expires_at = now() - interval '1 hour' where id = '${id}'`,
    )
    const error = await expectDenied(() =>
      asUser(db, frank, (d) => d.query(`select public.accept_invitation($1)`, [token])),
    )
    expect(error.message).toMatch(/expired/i)
  })

  it('refuses a revoked invitation', async () => {
    const { id, token } = await newInvite(db, w.alice, w.shared, frank.email)
    await asUser(db, w.alice, (d) =>
      d.query(`select public.revoke_invitation($1)`, [id]),
    )
    const error = await expectDenied(() =>
      asUser(db, frank, (d) => d.query(`select public.accept_invitation($1)`, [token])),
    )
    expect(error.message).toMatch(/revoked/i)
  })

  it('refuses a made-up token', async () => {
    const error = await expectDenied(() =>
      asUser(db, frank, (d) => d.query(`select public.accept_invitation('deadbeef')`)),
    )
    expect(error.message).toMatch(/not valid/i)
  })

  it('refuses acceptance from an unverified email', async () => {
    const { token } = await newInvite(db, w.alice, w.shared, frank.email)
    await db.exec(`set role authenticated;
      select set_config('request.jwt.claims',
        '{"sub":"${frank.id}","email":"${frank.email}","user_metadata":{"email_verified":false}}',
        false);`)
    const error = await expectDenied(() =>
      db.query(`select public.accept_invitation($1)`, [token]),
    )
    await db.exec(`reset role; select set_config('request.jwt.claims','',false);`)
    expect(error.message).toMatch(/verify your email/i)
  })

  it('never exposes the token hash to a client', async () => {
    await newInvite(db, w.alice, w.shared, frank.email)
    const error = await expectDenied(() =>
      asUser(db, w.alice, (d) => d.query(`select token_hash from public.invitations`)),
    )
    expect(error.message).toMatch(/permission denied/i)
  })

  it('hides invitations from non-owners', async () => {
    await newInvite(db, w.alice, w.shared, frank.email)
    const rows = await asUser(db, w.bob, async (d) =>
      (await d.query(`select id from public.invitations`)).rows,
    )
    expect(rows).toHaveLength(0)
  })

  it('refuses revocation by a non-owner', async () => {
    const { id } = await newInvite(db, w.alice, w.shared, frank.email)
    const error = await expectDenied(() =>
      asUser(db, w.bob, (d) => d.query(`select public.revoke_invitation($1)`, [id])),
    )
    expect(error.message).toMatch(/owner can revoke/i)
  })

  it('refuses to invite someone who is already a member', async () => {
    const error = await expectDenied(() =>
      newInvite(db, w.alice, w.shared, w.bob.email),
    )
    expect(error.message).toMatch(/already a member/i)
  })

  it('refuses invitations into a personal workspace', async () => {
    const error = await expectDenied(() =>
      newInvite(db, w.alice, w.personalA, frank.email),
    )
    expect(error.message).toMatch(/cannot have members/i)
  })

  it('supersedes an outstanding invitation when a new one is issued', async () => {
    const first = await newInvite(db, w.alice, w.shared, frank.email, 'viewer')
    const second = await newInvite(db, w.alice, w.shared, frank.email, 'editor')

    const stale = await expectDenied(() =>
      asUser(db, frank, (d) => d.query(`select public.accept_invitation($1)`, [first.token])),
    )
    expect(stale.message).toMatch(/revoked/i)

    await asUser(db, frank, (d) =>
      d.query(`select public.accept_invitation($1)`, [second.token]),
    )
    const role = await asUser(db, frank, async (d) =>
      (await d.query<{ role: string }>(
        `select role from public.workspace_members where workspace_id = $1 and user_id = $2`,
        [w.shared, frank.id],
      )).rows[0]!.role,
    )
    expect(role).toBe('editor')
  })

  it('redeems a token exactly once under concurrent acceptance', async () => {
    const { token } = await newInvite(db, w.alice, w.shared, frank.email)
    const attempts = await Promise.allSettled([
      asUser(db, frank, (d) => d.query(`select public.accept_invitation($1)`, [token])),
      asUser(db, frank, (d) => d.query(`select public.accept_invitation($1)`, [token])),
    ])
    expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1)
  })
})

describe('membership rules', () => {
  let w: World
  let db: Db

  beforeEach(async () => {
    w = await buildWorld()
    db = w.db
  })

  it('refuses to remove the last owner', async () => {
    const error = await expectDenied(() =>
      asUser(db, w.alice, (d) =>
        d.query(`delete from public.workspace_members where workspace_id = $1 and user_id = $2`, [
          w.shared,
          w.alice.id,
        ]),
      ),
    )
    expect(error.message).toMatch(/at least one owner/i)
  })

  it('refuses to demote the last owner', async () => {
    const error = await expectDenied(() =>
      asUser(db, w.alice, (d) =>
        d.query(
          `update public.workspace_members set role = 'viewer'
            where workspace_id = $1 and user_id = $2`,
          [w.shared, w.alice.id],
        ),
      ),
    )
    expect(error.message).toMatch(/at least one owner/i)
  })

  it('allows an owner to step down once another owner exists', async () => {
    await asUser(db, w.alice, (d) =>
      d.query(
        `update public.workspace_members set role = 'owner'
          where workspace_id = $1 and user_id = $2`,
        [w.shared, w.bob.id],
      ),
    )
    await asUser(db, w.alice, (d) =>
      d.query(
        `update public.workspace_members set role = 'editor'
          where workspace_id = $1 and user_id = $2`,
        [w.shared, w.alice.id],
      ),
    )
    const owners = await asUser(db, w.bob, async (d) =>
      (await d.query(
        `select user_id from public.workspace_members
          where workspace_id = $1 and role = 'owner'`,
        [w.shared],
      )).rows,
    )
    expect(owners).toHaveLength(1)
  })

  it('lets a viewer leave on their own', async () => {
    await asUser(db, w.vera, (d) =>
      d.query(`delete from public.workspace_members where workspace_id = $1 and user_id = $2`, [
        w.shared,
        w.vera.id,
      ]),
    )
    const rows = await asUser(db, w.vera, async (d) =>
      (await d.query(`select id from public.transactions where workspace_id = $1`, [w.shared]))
        .rows,
    )
    expect(rows).toHaveLength(0)
  })

  it('refuses to let an editor remove another member', async () => {
    await asUser(db, w.bob, (d) =>
      d.query(`delete from public.workspace_members where workspace_id = $1 and user_id = $2`, [
        w.shared,
        w.vera.id,
      ]),
    )
    const still = await asUser(db, w.alice, async (d) =>
      (await d.query(
        `select user_id from public.workspace_members where workspace_id = $1 and user_id = $2`,
        [w.shared, w.vera.id],
      )).rows,
    )
    expect(still).toHaveLength(1)
  })
})
