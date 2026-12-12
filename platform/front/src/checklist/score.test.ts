import { expect, test } from 'vitest'
import { SECTIONS } from './data.ts'
import { presenceScore } from './score.ts'

test('nothing done scores 0 and everything done scores 100', () => {
  expect(presenceScore(SECTIONS, () => 'pending').total).toBe(0)
  const all = presenceScore(SECTIONS, () => 'done')
  expect(all.total).toBe(100)
  expect(Object.values(all.areas).every((v) => v === 100)).toBe(true)
})

test('not applicable tasks leave the count, the scan counts as done, and priority weighs', () => {
  expect(presenceScore(SECTIONS, () => 'na')).toEqual({ total: 0, areas: { data: null, maps: null, social: null, site: null, trust: null } })
  const one = presenceScore(SECTIONS, (id) => (id === 'nap-canonico' ? 'done' : 'pending'))
  const scanned = presenceScore(SECTIONS, () => 'pending', { 'nap-canonico': { ok: true }, spf: { ok: false } })
  expect(scanned.areas.data).toBe(one.areas.data)
  expect(one.areas.data).toBeGreaterThan(0)
  expect(one.areas.maps).toBe(0)
  const opt = presenceScore(SECTIONS, (id) => (id === 'oficial-proteccion-datos' ? 'done' : 'pending'))
  expect(opt.areas.data!).toBeLessThan(one.areas.data!)
})
