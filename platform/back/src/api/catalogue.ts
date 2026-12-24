// The presence guide's catalogue (front/src/checklist/sections.json) as the public API sees it: sections,
// tasks and fields with a frozen `id`, a unique changeable `name` and old names kept as `aliases`.
import { readFileSync } from "node:fs";
import { z } from "zod";
import { config } from "../config.js";
import { notFound } from "../errors.js";

type T<V = string> = { es?: V; en?: V };
export type Lang = "en" | "es";
export type RawField = { id: string; name: string; aliases?: string[]; retired?: boolean; label: T; hint?: T; type?: "text" | "file"; accept?: string; multiple?: boolean; /** Public image: its files get a login-free link (media/public-files.ts). Never for documents. */ public?: boolean; kit?: string[]; maxLength?: number; /** Public copy (descriptions, bios, taglines): it may also be written in the company's other languages, stored as `<id>@<lang>`. */ copy?: boolean };
export type RawTask = { id: string; name: string; aliases?: string[]; retired?: boolean; title: T; why?: T; description?: T; steps?: T<string[]>; stepDetails?: T<string[]>; priority: string; fields?: RawField[] };
export type RawSection = { id: string; name: string; aliases?: string[]; retired?: boolean; group: string; title: T; summary?: T; items: RawTask[] };

/** The groups of the guide, in order; the catalogue tags each section with one id. */
export const GROUPS = [
  { id: "base", title: { en: "Business foundations", es: "Base del negocio" } },
  { id: "web", title: { en: "Website and analytics", es: "Sitio y medición" } },
  { id: "local", title: { en: "Search and maps", es: "Buscadores y mapas" } },
  { id: "social", title: { en: "Social networks", es: "Redes sociales" } },
  { id: "growth", title: { en: "Ads and operations", es: "Publicidad y operación" } },
  { id: "automation", title: { en: "Automation", es: "Automatización" } },
] as const;

export const DEFAULT_MAX_LENGTH = 5000;

/** `short-description@es` into its field reference and language (lowercase); no `@` means the main language. */
export const splitLang = (ref: string): [string, string | undefined] => {
  const i = ref.lastIndexOf("@");
  return i < 0 ? [ref, undefined] : [ref.slice(0, i), ref.slice(i + 1).trim().toLowerCase()];
};

let cache: RawSection[] | undefined;
export const loadCatalogue = () => (cache ??= JSON.parse(readFileSync(config.CATALOGUE_FILE, "utf8")) as RawSection[]);

/** The text in the language asked for; an English text missing falls back to Spanish and the other way round. */
export const text = <V>(t: T<V> | undefined, lang: Lang = "en"): V | undefined => t?.[lang] ?? t?.en ?? t?.es;

type Kind = "section" | "task" | "field";
export type Resolved<N> = { node: N; via: "id" | "name" | "alias" };
type Indexed = { id: string; name: string; aliases?: string[] };

function find<N extends Indexed>(nodes: N[], ref: string): Resolved<N> | undefined {
  const r = ref.trim().toLowerCase();
  let hit = nodes.find((n) => n.id === r);
  if (hit) return { node: hit, via: "id" };
  hit = nodes.find((n) => n.name === r);
  if (hit) return { node: hit, via: "name" };
  hit = nodes.find((n) => n.aliases?.includes(r));
  return hit && { node: hit, via: "alias" };
}

/** Every field with its global id `taskId/fieldId` (the stored id stays per task). */
export const allFields = () => loadCatalogue().flatMap((s) => s.items.flatMap((t) => (t.fields ?? []).map((f) => ({ ...f, id: `${t.id}/${f.id}`, fieldId: f.id, taskId: t.id }))));

/** A section, task or field by id, current name or alias; 404 when none matches. */
export function resolve(kind: "section", ref: string): Resolved<RawSection>;
export function resolve(kind: "task", ref: string): Resolved<RawTask>;
export function resolve(kind: "field", ref: string): Resolved<ReturnType<typeof allFields>[number]>;
export function resolve(kind: Kind, ref: string): Resolved<RawSection> | Resolved<RawTask> | Resolved<ReturnType<typeof allFields>[number]> {
  const cat = loadCatalogue();
  const hit = kind === "section" ? find(cat, ref) : kind === "task" ? find(cat.flatMap((s) => s.items), ref) : find(allFields(), ref);
  if (!hit) throw notFound(kind === "section" ? "Sección" : kind === "task" ? "Tarea" : "Campo");
  return hit as never;
}

/** Headers for a request that used an alias: it still works, and says what to use instead. */
export function aliasHeaders(...used: Resolved<Indexed>[]): Record<string, string> {
  const old = used.find((u) => u.via === "alias");
  return old ? { deprecation: "true", "x-current-name": old.node.name } : {};
}

// ---------- shapes of the discovery endpoints ----------
export const FieldDoc = z.object({
  id: z.string(),
  name: z.string(),
  aliases: z.array(z.string()),
  label: z.string(),
  hint: z.string().nullable(),
  type: z.enum(["text", "file", "kit"]),
  kit: z.array(z.string()).optional(),
  accept: z.string().optional(),
  multiple: z.boolean().optional(),
  maxLength: z.number(),
  copy: z.boolean().optional().describe("Public copy: also settable per other language of the company as `field@lang` (set_fields), see get_task translations"),
});
const TaskLine = z.object({ id: z.string(), name: z.string(), title: z.string(), priority: z.string() });
export const TaskDoc = TaskLine.extend({
  section: z.string(),
  description: z.string(),
  why: z.string(),
  steps: z.array(z.string()),
  fields: z.array(FieldDoc),
});
export const SectionDoc = z.object({ id: z.string(), name: z.string(), group: z.string(), title: z.string(), summary: z.string(), tasks: z.array(TaskDoc.omit({ section: true })) });
export const CatalogueDoc = z.object({
  groups: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      title: z.string(),
      sections: z.array(z.object({ id: z.string(), name: z.string(), title: z.string(), tasks: z.array(TaskLine) })),
    }),
  ),
});

const fieldDoc = (taskId: string, f: RawField, lang: Lang): z.infer<typeof FieldDoc> => ({
  id: `${taskId}/${f.id}`,
  name: f.name,
  aliases: f.aliases ?? [],
  label: text(f.label, lang) ?? f.id,
  hint: text(f.hint, lang) ?? null,
  type: f.kit?.length ? "kit" : f.type === "file" ? "file" : "text",
  ...(f.kit?.length ? { kit: f.kit } : {}),
  ...(f.accept ? { accept: f.accept } : {}),
  ...(f.multiple ? { multiple: true } : {}),
  maxLength: f.maxLength ?? DEFAULT_MAX_LENGTH,
  ...(f.copy ? { copy: true } : {}),
});
const taskLine = (t: RawTask, lang: Lang) => ({ id: t.id, name: t.name, title: text(t.title, lang) ?? t.id, priority: t.priority });
const taskBody = (t: RawTask, lang: Lang) => ({
  ...taskLine(t, lang),
  description: text(t.description, lang) ?? "",
  why: text(t.why, lang) ?? "",
  steps: text(t.steps, lang) ?? [],
  fields: (t.fields ?? []).filter((f) => !f.retired).map((f) => fieldDoc(t.id, f, lang)),
});

export const catalogueDoc = (lang: Lang): z.infer<typeof CatalogueDoc> => ({
  groups: GROUPS.map((g) => ({
    id: g.id,
    name: g.id,
    title: g.title[lang],
    sections: loadCatalogue()
      .filter((s) => s.group === g.id && !s.retired)
      .map((s) => ({ id: s.id, name: s.name, title: text(s.title, lang) ?? s.id, tasks: s.items.filter((t) => !t.retired).map((t) => taskLine(t, lang)) })),
  })),
});

export const sectionDoc = (s: RawSection, lang: Lang): z.infer<typeof SectionDoc> => ({
  id: s.id,
  name: s.name,
  group: s.group,
  title: text(s.title, lang) ?? s.id,
  summary: text(s.summary, lang) ?? "",
  tasks: s.items.filter((t) => !t.retired).map((t) => taskBody(t, lang)),
});

export const taskDoc = (t: RawTask, lang: Lang): z.infer<typeof TaskDoc> => ({ ...taskBody(t, lang), section: loadCatalogue().find((s) => s.items.includes(t))!.id });
