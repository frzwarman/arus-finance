import { describe, expect, it } from 'vitest'
import { clearSensitiveCache, createQueryClient, qk } from '@/app/query'

const USER_A = 'aaaaaaaa-0000-0000-0000-000000000001'
const USER_B = 'bbbbbbbb-0000-0000-0000-000000000002'
const WS_A = 'wwwwwwww-0000-0000-0000-00000000000a'
const WS_B = 'wwwwwwww-0000-0000-0000-00000000000b'

describe('cache key scoping', () => {
  it('never collides between users or workspaces', () => {
    expect(qk.workspaces(USER_A)).not.toEqual(qk.workspaces(USER_B))
    expect(qk.accounts(WS_A)).not.toEqual(qk.accounts(WS_B))
    expect(qk.transactions(WS_A, { q: 'x' })).not.toEqual(qk.transactions(WS_B, { q: 'x' }))
    // Different filters within one workspace are different entries too.
    expect(qk.transactions(WS_A, { q: 'x' })).not.toEqual(qk.transactions(WS_A, { q: 'y' }))
  })

  it('prefixes every workspace key with the workspace, so one match finds them all', () => {
    const prefix = qk.ws(WS_A)
    for (const key of [qk.accounts(WS_A), qk.balances(WS_A), qk.budgets(WS_A, '2026-09')]) {
      expect(key.slice(0, prefix.length)).toEqual([...prefix])
    }
    expect(qk.balances(WS_B).slice(0, prefix.length)).not.toEqual([...prefix])
  })
})

describe('clearSensitiveCache', () => {
  it('leaves nothing financial behind after sign-out', async () => {
    const client = createQueryClient()
    client.setQueryData(qk.accounts(WS_A), [{ id: 'acc', balance: '1000000' }])
    client.setQueryData(qk.workspaces(USER_A), [{ id: WS_A }])
    expect(client.getQueryCache().getAll()).toHaveLength(2)

    clearSensitiveCache(client)
    await new Promise((r) => setTimeout(r, 0))

    expect(client.getQueryCache().getAll()).toHaveLength(0)
    expect(client.getQueryData(qk.accounts(WS_A))).toBeUndefined()
  })
})
