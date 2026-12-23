import { describe, expect, test } from 'vitest'
import { PRESENCE_GROUPS } from '../logic.ts'
import { draftInput, isFile, itemHref, ITEMS, savedData, SECTIONS, tally } from './data.ts'

import idMap from './id-map.json'
import packs from './packs.json'

describe('catalogue identifiers', () => {
  const sections = SECTIONS
  const tasks = sections.flatMap((s) => s.items)
  const fields = tasks.flatMap((i) => i.fields.map((f) => ({ ...f, key: `${i.id}/${f.id}` })))
  const nodes = [...sections, ...tasks, ...fields]
  const ids = [...sections.map((s) => s.id), ...tasks.map((i) => i.id), ...fields.map((f) => f.key)]
  const names = nodes.map((n) => n.name)
  const ID = /^[a-z0-9]+(-[a-z0-9]+)*(\/[a-z0-9]+(-[a-z0-9]+)*)?$/
  const NAME = /^[a-z0-9_]+(\.[a-z0-9_]+){0,2}$/

  test('ids and names are unique and use an English-only ASCII charset', () => {
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(names).size).toBe(names.length)
    for (const i of ids) expect(i).toMatch(ID)
    for (const n of names) expect(n).toMatch(NAME)
    for (const g of PRESENCE_GROUPS) expect(g.id).toMatch(/^[a-z]+$/)
  })

  test('aliases are never an id or another name', () => {
    const taken = new Set([...ids, ...names])
    const seen = new Set<string>()
    for (const n of nodes) {
      expect(Array.isArray(n.aliases)).toBe(true)
      for (const a of n.aliases) {
        expect(a).toMatch(/^[a-z0-9_.-]+$/)
        expect(taken.has(a) || seen.has(a), a).toBe(false)
        seen.add(a)
      }
    }
  })

  test('every id in packs, related and dependsOn exists, and the id map points at real ids', () => {
    const taskIds = new Set(tasks.map((i) => i.id))
    for (const i of tasks) for (const r of [...(i.related ?? []), ...(i.dependsOn ?? [])]) expect(taskIds.has(r), r).toBe(true)
    for (const [type, list] of Object.entries(packs)) for (const p of list as string[]) expect(taskIds.has(p), `${type}: ${p}`).toBe(true)
    for (const v of Object.values(idMap.tasks)) expect(taskIds.has(v) || v === 'business-profile', v).toBe(true)
    for (const v of Object.values(idMap.sections)) expect(sections.some((s) => s.id === v), v).toBe(true)
  })
})

describe('checklist content', () => {
  const items = SECTIONS.flatMap((s) => s.items)

  test('ids are unique kebab-case and every dependency exists', () => {
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length)
    for (const i of items) {
      expect(i.id).toMatch(/^[a-z0-9-]{1,80}$/)
      for (const d of i.dependsOn ?? []) expect(ITEMS.has(d), `${i.id} depends on ${d}`).toBe(true)
    }
  })

  test('every item has both languages, steps and https links', () => {
    for (const i of items) {
      for (const lang of ['es', 'en'] as const) {
        expect(i.title[lang], i.id).toBeTruthy()
        expect(i.why[lang], i.id).toBeTruthy()
        expect(i.steps[lang].length, i.id).toBeGreaterThan(0)
      }
      expect(i.steps.es.length, i.id).toBe(i.steps.en.length)
      const fieldIds = i.fields.map((f) => f.id)
      expect(new Set(fieldIds).size, i.id).toBe(fieldIds.length)
      for (const f of i.fields) {
        expect(f.id, i.id).toMatch(/^[a-z0-9-]{1,60}$/)
        expect([undefined, 'text', 'file'], `${i.id}.${f.id}`).toContain(f.type)
        if (f.public) expect(isFile(f) && f.accept?.startsWith('image/'), `${i.id}.${f.id} public must be an image file field`).toBe(true)
        if (isFile(f)) expect(f.accept, `${i.id}.${f.id}`).toBeTruthy()
        expect(f.label.es && f.label.en, `${i.id}.${f.id}`).toBeTruthy()
        if (f.hint) expect(f.hint.es && f.hint.en, `${i.id}.${f.id}`).toBeTruthy()
      }
      expect(['essential', 'recommended', 'optional']).toContain(i.priority)
      for (const l of i.links) expect(l.url, i.id).toMatch(/^https:\/\//)
      for (const l of i.doAt ?? []) expect(l.url, i.id).toMatch(/^https:\/\//)
      for (const r of i.related ?? []) {
        expect(ITEMS.has(r), `${i.id} relates to ${r}`).toBe(true)
        expect(r, i.id).not.toBe(i.id)
      }
      if (i.stepDetails) {
        expect(i.stepDetails.es.length, i.id).toBe(i.steps.es.length)
        expect(i.stepDetails.en.length, i.id).toBe(i.steps.en.length)
      }
      if (i.description) expect(i.description.es && i.description.en, i.id).toBeTruthy()
    }
  })

  test('every section sits in a known group and every group has sections', () => {
    const ids = PRESENCE_GROUPS.map((g) => g.id) as string[]
    for (const s of SECTIONS) expect(ids, s.id).toContain(s.group)
    for (const g of ids) expect(SECTIONS.some((s) => s.group === g), g).toBe(true)
  })

  test('no em dash anywhere', () => {
    expect(JSON.stringify(SECTIONS)).not.toContain(String.fromCharCode(0x2014))
  })
})

test('tally leaves not-applicable items out of the total', () => {
  const its = [
    { id: 'a', priority: 'essential' },
    { id: 'b', priority: 'essential' },
    { id: 'c', priority: 'optional' },
  ] as Parameters<typeof tally>[0]
  const st = { a: 'done', b: 'pending', c: 'na' } as const
  expect(tally(its, (id) => st[id as keyof typeof st])).toEqual({ done: 1, total: 2, essentialLeft: 1 })
})

test('the draft input carries the Spanish task, field ids, saved values, other data and the note', () => {
  const text = (i: (typeof SECTIONS)[number]['items'][number]) => i.fields.filter((f) => !isFile(f))
  const section = SECTIONS.find((s) => s.items.some((i) => text(i).length > 1 && i.fields.some(isFile)))!
  const item = section.items.find((i) => text(i).length > 1 && i.fields.some(isFile))!
  const [a, b] = text(item)
  const input = draftInput(section, item, '  usa tono formal ', { [a!.id]: ' hola ', [b!.id]: '  ' }, 'otra / campo: x')
  expect(input).toMatchObject({ item: item.id, seccion: section.title.es, tarea: item.title.es, notas: 'usa tono formal', datos: 'otra / campo: x' })
  // File fields are not drafted.
  expect(input.campos.split('\n')).toHaveLength(text(item).length)
  expect(input.campos.startsWith(`- ${a!.id}: ${a!.label.es}`)).toBe(true)
  expect(input.valores).toBe(`${a!.id}: hola`)
  expect(input.pasos.startsWith('1. ')).toBe(true)
})

test('saved data lists the other tasks with readable names', () => {
  const item = [...ITEMS.values()].find((i) => i.fields.length > 0)!
  const f = item.fields[0]!
  const row = (itemId: string, values: Record<string, string>) => ({ itemId, status: 'pending' as const, note: null, values, updatedAt: '', updatedBy: null })
  const rows = [row(item.id, { [f.id]: 'v1', 'retired-field': 'v2' }), row('retired-item', { x: 'y' }), row('other', {})]
  expect(savedData(rows)).toBe(`${item.title.es} / ${f.label.es}: v1\n${item.title.es} / retired-field: v2`)
  expect(savedData(rows, item.id)).toBe('')
})

test('a task link points to its own group page', () => {
  const s = SECTIONS.find((x) => x.group === 'social')!
  expect(itemHref(s.items[0]!.id)).toBe(`/presencia/social#${s.items[0]!.id}`)
})
