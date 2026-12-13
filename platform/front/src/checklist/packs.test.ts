import { expect, test } from 'vitest'
import { ITEMS } from './data.ts'
import { BUSINESS_TYPES, businessTypeOf, starterPack } from './packs.ts'

test('every pack id exists, packs have 15 to 35 tasks and every type has one', () => {
  for (const t of BUSINESS_TYPES) {
    const ids = starterPack(t.value)
    expect(ids.length).toBeGreaterThanOrEqual(15)
    expect(ids.length).toBeLessThanOrEqual(35)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(ITEMS.has(id), `${t.value}: ${id}`).toBe(true)
  }
})

test('the business type is read from the profile and unknown types fall back', () => {
  expect(businessTypeOf({ type: 'food' })).toBe('food')
  expect(businessTypeOf({ type: 'nope' })).toBeUndefined()
  expect(starterPack(undefined)).toEqual(starterPack('other'))
  expect(starterPack('food')).toContain('waze')
  expect(starterPack('food')).not.toContain('tiktok-business-account')
})
