import { describe, expect, it } from 'vitest'
import { tell } from '@/features/transactions/history'
import type { AuditEvent } from '@/types/database'

const NAMES: Record<string, string> = { a1: 'BCA', a2: 'GoPay', c1: 'Food' }
const row = { amount: 30_000, type: 'expense', occurred_on: '2026-12-22', account_id: 'a1', transfer_account_id: null, category_id: 'c1', payee: 'Gojek', note: null, updated_at: 'x' }
const event = (action: AuditEvent['action'], after: object = {}) =>
  ({ action, before: action === 'insert' ? null : row, after: action === 'delete' ? null : { ...row, ...after } }) as unknown as AuditEvent
/** Intl separates "Rp" with a no-break space. */
const say = (e: AuditEvent) => tell(e, 'Budi', (id) => NAMES[id]).replaceAll('\u00a0', ' ')

describe('the history of an entry', () => {
  it('says who, what, and what stood there before', () => {
    expect(say(event('insert'))).toBe('Budi added this')
    expect(say(event('delete'))).toBe('Budi deleted this')
    expect(say(event('update', { amount: 30_500 }))).toBe('Budi changed the amount from Rp 30.000 to Rp 30.500')
  })

  it('reads amounts that arrive as text as the same number', () => {
    expect(say(event('update', { amount: '30500' }))).toBe('Budi changed the amount from Rp 30.000 to Rp 30.500')
  })

  it('joins several changes, and gives accounts and categories their names', () => {
    expect(say(event('update', { account_id: 'a2', payee: null, note: 'Late' }))).toBe(
      'Budi changed the account from BCA to GoPay, the payee from “Gojek” to nothing, and the note from nothing to “Late”',
    )
    expect(say(event('update', { category_id: 'gone' }))).toBe('Budi changed the category from Food to one that is gone')
  })

  it('is honest about a save that changed nothing', () => {
    expect(say(event('update', { updated_at: 'y' }))).toBe('Budi saved this without changing it')
  })
})
