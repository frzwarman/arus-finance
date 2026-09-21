import { describe, expect, it } from 'vitest'
import { isDenied, messageFor } from '@/lib/errors'

describe('messageFor', () => {
  it('turns the disabled-provider 400 into a setup instruction', () => {
    const raw = { code: 400, error_code: 'validation_failed', message: 'Unsupported provider: provider is not enabled' }
    expect(messageFor(raw)).toContain('Authentication -> Providers -> Google')
  })

  it('maps policy denials and keeps our own sentences', () => {
    expect(messageFor({ code: '42501' })).toBe('You do not have permission to do that.')
    expect(messageFor({ message: 'Invitation has expired.' })).toBe('Invitation has expired.')
    expect(isDenied({ code: '42501' })).toBe(true)
  })

  it('does not leak constraint text', () => {
    const msg = messageFor({ code: '23505', message: 'duplicate key value violates unique constraint "accounts_unique_name"' })
    expect(msg).toBe('That already exists.')
  })
})
