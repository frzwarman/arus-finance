import { describe, expect, it } from 'vitest'
import { initialsFor } from '@/components/ui/avatar'
import { coverCrop } from '@/features/settings/avatar'

describe('initialsFor', () => {
  it('prefers the display name, two letters', () => {
    expect(initialsFor('Fariz Rahman', 'someone@example.com')).toBe('FR')
  })
  it('falls back to the email local part', () => {
    expect(initialsFor(null, 'budi.santoso@example.com')).toBe('BS')
  })
  it('never renders empty', () => {
    expect(initialsFor('   ', null)).toBe('?')
  })
})

describe('coverCrop', () => {
  it('takes the centre square of a landscape image', () => {
    expect(coverCrop(200, 100)).toEqual({ sx: 50, sy: 0, size: 100 })
  })
  it('takes the centre square of a portrait image', () => {
    expect(coverCrop(100, 300)).toEqual({ sx: 0, sy: 100, size: 100 })
  })
  it('leaves a square alone', () => {
    expect(coverCrop(64, 64)).toEqual({ sx: 0, sy: 0, size: 64 })
  })
})
