import { expect, test } from 'vitest'
import { ITEMS } from './data.ts'
import { PREFILL_TARGETS, prefillFromSite } from './prefill.ts'

test('every field the website check fills exists in the guide', () => {
  for (const [itemId, fieldId] of PREFILL_TARGETS) expect(ITEMS.get(itemId)?.fields.some((f) => f.id === fieldId), `${itemId}/${fieldId}`).toBe(true)
})

test('fills empty fields only and keeps what the client wrote', () => {
  const found = {
    social: { instagram: { url: 'https://instagram.com/sol', handle: 'sol' }, linkedin: { url: 'https://linkedin.com/company/sol', handle: 'sol' } },
    emails: ['hola@sol.example'],
    phones: ['+5072223333'],
    whatsapp: ['50760000000'],
    pages: [{ url: 'https://sol.example/', kind: 'home', title: 'Sol' }, { url: 'https://sol.example/privacidad', kind: 'privacy', title: '' }],
  }
  const rows = [{ itemId: 'nap-canonico', status: 'pending' as const, note: null, values: { 'main-phone': '+507 6000-0000', other: 'x' }, updatedBy: null, updatedAt: '' }]
  const { saves, fields } = prefillFromSite('https://sol.example/', found, rows)
  const by = Object.fromEntries(saves.map((s) => [s.itemId, s.values]))
  expect(by['nap-canonico']).toEqual({ 'main-phone': '+507 6000-0000', other: 'x', 'whatsapp-number': '+50760000000' })
  expect(by['meta-instagram-perfil']).toEqual({ username: 'sol' })
  expect(by['linkedin-pagina']).toEqual({ 'public-url': 'https://linkedin.com/company/sol', website: 'https://sol.example/' })
  expect(by['datos-estructurados-negocio']!['sameas-urls']).toBe('https://instagram.com/sol\nhttps://linkedin.com/company/sol')
  expect(by['politica-privacidad']).toEqual({ 'published-url': 'https://sol.example/privacidad' })
  expect(by['meta-whatsapp-enlaces']).toEqual({ 'base-link': 'https://wa.me/50760000000' })
  expect(fields).toBe(Object.values(by).reduce((n, v) => n + Object.keys(v).length, 0) - 2)
})
