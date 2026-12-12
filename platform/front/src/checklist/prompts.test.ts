import { expect, test } from 'vitest'
import { SECTIONS } from './data.ts'
import { MAX_PROMPT, sectionPrompt, taskPrompt } from './prompts.ts'

const ctx = (done: string[] = []) => ({
  business: 'Café Sol',
  context: 'Cafetería en Panamá. '.repeat(500),
  values: { [SECTIONS[0]!.items[0]!.id]: Object.fromEntries(SECTIONS[0]!.items[0]!.fields.map((f) => [f.id, 'valor guardado'])) },
  done: (id: string) => done.includes(id),
})

test('task prompt carries the business, the task and the saved values, without inventing', () => {
  const s = SECTIONS[0]!
  const i = s.items[0]!
  const p = taskPrompt(s, i, ctx())
  expect(p).toContain('Café Sol')
  expect(p).toContain(i.title.es)
  expect(p).toContain(i.why.es)
  expect(p).toContain('no inventes')
  if (i.fields.some((f) => f.type !== 'file' && !f.kit)) expect(p).toContain('valor guardado')
  expect(p).not.toContain(String.fromCharCode(8212))
})

test('section prompt lists only pending tasks and the progress', () => {
  const s = SECTIONS.find((x) => x.items.length > 1)!
  const [a, ...rest] = s.items
  const p = sectionPrompt(s, s.items, ctx([a!.id]))
  expect(p).toContain(`1 de ${s.items.length} tareas hechas`)
  expect(p).not.toContain(`- ${a!.title.es}:`)
  expect(p).toContain(`- ${rest[0]!.title.es}:`)
  expect(p).toContain('pregúntamelo')
})

test('every prompt stays under the cap and long context is cut with a note', () => {
  let max = 0
  for (const s of SECTIONS) {
    const p = sectionPrompt(s, s.items, ctx())
    max = Math.max(max, p.length)
    expect(p.length).toBeLessThanOrEqual(MAX_PROMPT + 40)
    for (const i of s.items) expect(taskPrompt(s, i, ctx()).length).toBeLessThanOrEqual(MAX_PROMPT + 40)
  }
  expect(taskPrompt(SECTIONS[0]!, SECTIONS[0]!.items[0]!, ctx())).toContain('[texto recortado]')
  console.log('largest section prompt', max)
})
