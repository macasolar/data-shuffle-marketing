// Ready-made prompts a person pastes into ChatGPT, Claude or Gemini. Pure functions; always Spanish,
// the assistant answers in the business's own language.
import type { Item, Section } from './data.ts'
import { isFile } from './data.ts'

export type PromptCtx = {
  business: string
  /** The business context text (what the company wrote about itself). */
  context: string
  /** Saved text values per task id, then per field id. */
  values: Record<string, Record<string, string>>
  /** Whether a task is already done. */
  done: (id: string) => boolean
}

export const MAX_PROMPT = 12_000
const MAX_CONTEXT = 3_000

const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}... [texto recortado]` : s)

const known = (item: Item, ctx: PromptCtx) =>
  item.fields
    .filter((f) => ctx.values[item.id]?.[f.id]?.trim())
    .map((f) => `- ${f.label.es}: ${cut(ctx.values[item.id]![f.id]!.trim(), 400)}`)

const head = (ctx: PromptCtx) =>
  [`Negocio: ${ctx.business || '(sin nombre)'}`, ctx.context.trim() ? `Contexto del negocio:\n${cut(ctx.context.trim(), MAX_CONTEXT)}` : 'Contexto del negocio: aún no lo escribí.'].join('\n')

const rules = `Reglas: no inventes datos (precios, horarios, direcciones, cifras, clientes). Si te falta un dato, pregúntamelo antes de escribir. Responde en el idioma y con las expresiones del país del negocio, en español sencillo, sin jerga técnica.`

// Over the cap, the middle is cut and the closing rules stay.
const finish = (s: string) => (s.length <= MAX_PROMPT ? s : `${cut(s, MAX_PROMPT - rules.length - 2)}\n\n${rules}`)

/** The prompt for one task: why, steps, fields and what is already saved. */
export function taskPrompt(section: Section, item: Item, ctx: PromptCtx): string {
  const fields = item.fields.filter((f) => !isFile(f) && !f.kit).map((f) => `- ${f.label.es}${f.hint ? ` (${f.hint.es})` : ''}`)
  const saved = known(item, ctx)
  return finish(
    [
      `Actúa como experto en presencia en línea para este negocio y ayúdame con una tarea de la sección "${section.title.es}".`,
      head(ctx),
      `Tarea: ${item.title.es}${ctx.done(item.id) ? ' (ya está hecha, ayúdame a revisarla)' : ''}`,
      `Por qué importa: ${item.why.es}`,
      `Pasos de referencia:\n${item.steps.es.map((s, i) => `${i + 1}. ${s}`).join('\n')}`,
      fields.length ? `Datos o textos que necesito:\n${fields.join('\n')}` : '',
      saved.length ? `Lo que ya tengo guardado:\n${saved.join('\n')}` : '',
      `Dame: (1) los textos concretos listos para copiar, (2) un paso a paso para hacerlo yo mismo, y (3) la lista de lo que te falta saber de mi negocio.`,
      rules,
    ]
      .filter(Boolean)
      .join('\n\n'),
  )
}

/** The prompt for a whole section: its pending tasks, briefly, plus what is known and the progress. */
export function sectionPrompt(section: Section, items: Item[], ctx: PromptCtx): string {
  const pending = items.filter((i) => !ctx.done(i.id))
  const doneCount = items.length - pending.length
  const list = pending.map((i) => `- ${i.title.es}: ${cut(i.why.es, 160)} Pasos: ${i.steps.es.map((s) => cut(s, 90)).join('; ')}`)
  const data = items.flatMap((i) => {
    const k = known(i, ctx)
    return k.length ? [`${i.title.es}:`, ...k] : []
  })
  const body = [
    `Actúa como experto en presencia en línea para este negocio. Vamos a trabajar la sección "${section.title.es}": ${section.summary.es}`,
    head(ctx),
    `Avance: ${doneCount} de ${items.length} tareas hechas, ${pending.length} pendientes.`,
    pending.length ? `Tareas pendientes:\n${list.join('\n')}` : 'No quedan tareas pendientes: revisa que todo esté bien y dime qué mejorar.',
    data.length ? `Datos que ya tengo:\n${data.join('\n')}` : '',
    `Para cada tarea pendiente, dame los textos concretos listos para copiar y un paso a paso en español sencillo. Empieza por lo más importante. Si te falta un dato de mi negocio, pregúntamelo en vez de inventarlo.`,
    rules,
  ]
    .filter(Boolean)
    .join('\n\n')
  return finish(body)
}
