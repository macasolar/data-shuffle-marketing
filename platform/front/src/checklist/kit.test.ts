import { expect, test } from 'vitest'
import { savedData, SECTIONS } from './data.ts'
import { contrast, KIT_ITEM, KIT_SECTIONS, KIT_SLOTS, KIT_SPECS, kitProgress, kitText, parseColors } from './kit.ts'

const row = (itemId: string, values: Record<string, string>) => ({ itemId, status: 'pending' as const, note: null, values, updatedAt: '', updatedBy: null })

test('kit slot ids are unique and every guide field that points to the kit names a real slot', () => {
  const ids = KIT_SECTIONS.flatMap((s) => s.slots.map((x) => x.id))
  expect(new Set(ids).size).toBe(ids.length)
  for (const i of SECTIONS.flatMap((s) => s.items)) for (const f of i.fields) for (const k of f.kit ?? []) expect(KIT_SLOTS.has(k), `${i.id}.${f.id} -> ${k}`).toBe(true)
})

test('the palette parser keeps valid colours and survives junk', () => {
  expect(parseColors('[{"name":"Rojo","hex":"#E8503A","role":"primary"},{"hex":"red"}]')).toEqual([{ name: 'Rojo', hex: '#e8503a', role: 'primary' }])
  expect(parseColors('not json')).toEqual([])
  expect(parseColors(undefined)).toEqual([])
})

test('contrast follows WCAG: black on white is 21, a colour on itself is 1', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
  expect(contrast('#e8503a', '#e8503a')).toBeCloseTo(1, 5)
  expect(contrast('#ffffff', '#767676')).toBeGreaterThanOrEqual(4.5)
})

test('the AI gets the kit first, colours spelled out, files left out', () => {
  const kit = row(KIT_ITEM, { colors: '[{"name":"Rojo","hex":"#e8503a","role":"primary"}]', tone: 'cercano', 'logo-primary': 'x' })
  expect(kitText(kit)).toBe('Kit de marca / Paleta: Rojo #e8503a\nKit de marca / Tono: cercano')
  expect(savedData([kit]).startsWith('Kit de marca / Paleta')).toBe(true)
  expect(kitProgress(kit, new Set(['logo-primary'])).done).toBe(3)
})

test('every kit slot has its description and rules in both languages, sourced from https pages', () => {
  for (const s of KIT_SECTIONS.flatMap((x) => x.slots)) {
    const spec = KIT_SPECS[s.id]
    expect(spec, s.id).toBeTruthy()
    expect(spec!.description.es && spec!.description.en, s.id).toBeTruthy()
    expect(spec!.rules.es.length, s.id).toBe(spec!.rules.en.length)
    for (const u of spec!.sources) expect(u, s.id).toMatch(/^https:\/\//)
  }
  expect(JSON.stringify(KIT_SPECS)).not.toContain(String.fromCharCode(0x2014))
})
