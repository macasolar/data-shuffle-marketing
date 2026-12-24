// The AI of the presence guide through the public API: start a task or plan job, read it, apply its suggestions,
// and the copy-paste prompt for people without the AI. Same workflows and inputs as the portal's "Hazlo con IA".
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_MAX_LENGTH, loadCatalogue, type RawTask, resolve, splitLang } from "./catalogue.js";
import { autoVersion } from "./history.js";
import { KIT_ITEM, KIT_SLOTS } from "./kit-slots.js";
import { PROFILE_ITEM } from "./content.js";
import { LANGUAGE_NAME } from "./profile-rules.js";
import { companiesOfKey, companyOfKey, type KeyCtx } from "./service.js";
import { assertWrite, fail, findField, globalId, patchTask } from "./write.js";
import { requireAi } from "../billing/plans.js";
import { getDb } from "../db/client.js";
import { checklistProgress, jobs, jobSteps, tenants } from "../db/schema.js";
import { createJob } from "../engine/engine.js";
import type { Deps } from "../engine/types.js";
import type { PresenceFieldsOutput } from "../workflows/schemas.js";
import { CONTEXT_KEY, planSources } from "../routes/checklist.routes.js";
import { MEMBER_WORKFLOWS } from "../routes/jobs.routes.js";

const es = <V>(t: { es?: V; en?: V } | undefined) => t?.es ?? t?.en;
const isText = (f: NonNullable<RawTask["fields"]>[number]) => !f.retired && f.type !== "file" && !f.kit?.length;
const taskWithSection = (ref: string) => {
  const task = resolve("task", ref).node;
  return { task, section: loadCatalogue().find((s) => s.items.includes(task))! };
};
const payer = (k: KeyCtx) => ({ id: k.userId, role: (k.isAdmin ? "platform_admin" : "member") as "platform_admin" | "member" });
const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n).trimEnd()}... [texto recortado]` : s);

const rowsOf = (tenantId: string) => getDb().select().from(checklistProgress).where(eq(checklistProgress.tenantId, tenantId));
type Row = Awaited<ReturnType<typeof rowsOf>>[number];

/** The brand kit (colours spelled out) and every other task's saved values, one line each, Spanish names. */
function othersText(rows: Row[], except: string) {
  const lines: string[] = [];
  const profile = Object.entries(rows.find((r) => r.itemId === PROFILE_ITEM)?.values ?? {}).filter(([key]) => !["plan-add", "baseline"].includes(key));
  if (profile.length) lines.push(...[mainLanguage(profile)].filter(Boolean), "Perfil del negocio:", ...profile.map(([key, v]) => `- ${key}: ${v}`));
  const kit = rows.find((r) => r.itemId === KIT_ITEM)?.values ?? {};
  for (const [id, s] of Object.entries(KIT_SLOTS)) {
    const v = kit[id]?.trim();
    if (!v || s.kind === "file") continue;
    const value = s.kind === "colors" ? safeColors(v) : v;
    if (value) lines.push(`Kit de marca / ${s.es}: ${value}`);
  }
  const tasks = new Map(loadCatalogue().flatMap((s) => s.items.map((t) => [t.id, t] as const)));
  for (const r of rows) {
    const t = tasks.get(r.itemId);
    if (!t || r.itemId === except) continue;
    for (const [key, v] of Object.entries(r.values)) {
      const [fid, lang] = splitLang(key);
      lines.push(`${es(t.title)} / ${es(t.fields?.find((f) => f.id === fid)?.label) ?? fid}${lang ? ` (${lang})` : ""}: ${v}`);
    }
  }
  return lines.join("\n").slice(0, 20_000);
}
/** The prompts write "in the business's language as the context shows": say it plainly when the profile has it. */
const mainLanguage = (profile: [string, string][]) => {
  const lang = profile.find(([key]) => key === "language")?.[1];
  return lang && LANGUAGE_NAME[lang] ? `Idioma principal de los textos (escribe en este idioma): ${LANGUAGE_NAME[lang]}` : "";
};
const safeColors = (v: string) => {
  try {
    return (JSON.parse(v) as { name?: string; role?: string; hex: string }[]).map((c) => `${c.name || c.role} ${c.hex}`).join(", ");
  } catch {
    return "";
  }
};

export type JobOut = { jobId: string; workflow: string; status: string };

/** Starts the AI for one task: presence-fields when it has text fields (drafts), else presence-task (what to do). */
export async function startTaskAi(k: KeyCtx, deps: Deps, companyId: string, taskRef: string): Promise<JobOut> {
  assertWrite(k);
  await companyOfKey(k, companyId);
  await requireAi(payer(k), companyId);
  const { task, section } = taskWithSection(taskRef);
  const rows = await rowsOf(companyId);
  const mine = rows.find((r) => r.itemId === task.id);
  const textFields = (task.fields ?? []).filter(isText);
  const input = {
    item: task.id,
    seccion: es(section.title) ?? section.id,
    tarea: es(task.title) ?? task.id,
    campos: textFields.map((f) => `- ${f.id}: ${es(f.label)}${es(f.hint) ? ` (${es(f.hint)})` : ""}`).join("\n"),
    valores: textFields.filter((f) => mine?.values[f.id]?.trim()).map((f) => `${f.id}: ${mine!.values[f.id]!.trim()}`).join("\n"),
    datos: othersText(rows, task.id),
    pasos: (es(task.steps) ?? []).map((s, i) => `${i + 1}. ${s}`).join("\n"),
    notas: mine?.note?.trim() ?? "",
  };
  const workflow = textFields.length ? "presence-fields" : "presence-task";
  const job = await createJob(deps, { tenantId: companyId, workflowId: workflow, input, userId: k.userId });
  return { jobId: job.id, workflow, status: job.status };
}

/** Starts the plan workflow. Without the portal's fit rules every task is offered, with its status and no stage. */
export async function startPlan(k: KeyCtx, deps: Deps, companyId: string): Promise<JobOut> {
  assertWrite(k);
  await companyOfKey(k, companyId);
  await requireAi(payer(k), companyId);
  await autoVersion(companyId, "before_plan", k.userId);
  const rows = await rowsOf(companyId);
  const status = new Map(rows.map((r) => [r.itemId, r.status]));
  const profile = Object.entries(rows.find((r) => r.itemId === PROFILE_ITEM)?.values ?? {}).filter(([key]) => !["plan-add", "baseline"].includes(key));
  const tareas = loadCatalogue().flatMap((s) => s.items.filter((t) => !t.retired).map((t) => `${t.id} | ${es(s.title)} | ${es(t.title)} | ${t.priority} | - | ${status.get(t.id) ?? "pending"}`));
  const perfil = profile.length ? `${[mainLanguage(profile), "Perfil del negocio:"].filter(Boolean).join("\n")}\n${profile.map(([key, v]) => `${key}: ${v}`).join("\n")}` : "";
  const job = await createJob(deps, { tenantId: companyId, workflowId: "presence-plan", input: { perfil, tareas: tareas.join("\n"), ...(await planSources(companyId)) }, userId: k.userId });
  return { jobId: job.id, workflow: "presence-plan", status: job.status };
}

export const JobView = z.object({
  id: z.uuid(),
  company_id: z.uuid(),
  workflow: z.string(),
  task: z.string().nullable(),
  status: z.string(),
  error: z.string().nullable(),
  created_at: z.date(),
  output: z.unknown(),
});

/** The job when it belongs to a company the key reaches and is one of the presence workflows; 404 otherwise. */
async function ownJob(k: KeyCtx, id: string) {
  const [job] = await getDb().select().from(jobs).where(eq(jobs.id, id));
  if (!job || !MEMBER_WORKFLOWS.includes(job.workflowId) || !(await companiesOfKey(k)).some((c) => c.id === job.tenantId)) throw fail("not_found", "Job not found, or not reachable with this key.", 404);
  return job;
}
const outputOf = async (jobId: string) => (await getDb().select({ output: jobSteps.output }).from(jobSteps).where(and(eq(jobSteps.jobId, jobId), eq(jobSteps.stepId, "write"))))[0]?.output ?? null;

export async function getJob(k: KeyCtx, id: string): Promise<z.infer<typeof JobView>> {
  const job = await ownJob(k, id);
  const item = (job.input as { item?: unknown } | null)?.item;
  return { id: job.id, company_id: job.tenantId, workflow: job.workflowId, task: typeof item === "string" ? item : null, status: job.status, error: job.error, created_at: job.createdAt, output: job.status === "succeeded" ? await outputOf(job.id) : null };
}

export const ApplyBody = z.strictObject({ fields: z.array(z.string().min(1).max(160)).max(80).optional().describe("Only these fields (id or name); default all") });

/** Saves the texts a finished presence-fields job suggested into the task, through the normal write path (history included). */
export async function applyJob(k: KeyCtx, id: string, body: z.infer<typeof ApplyBody>) {
  assertWrite(k);
  const job = await ownJob(k, id);
  const item = (job.input as { item?: string }).item;
  if (job.workflowId !== "presence-fields" || !item) throw fail("nothing_to_apply", "Only a finished task draft (workflow presence-fields) has values to apply.", 422);
  if (job.status !== "succeeded") throw fail("job_not_finished", `The job is ${job.status}; apply it once it has succeeded.`, 409);
  const task = resolve("task", item).node;
  const wanted = body.fields && new Set(body.fields.map((f) => findField(task, f)?.node.id ?? f));
  const values: Record<string, string> = {};
  const skipped: { field: string; reason: string }[] = [];
  for (const c of ((await outputOf(job.id)) as PresenceFieldsOutput | null)?.campos ?? []) {
    const f = (task.fields ?? []).find((x) => x.id === c.campo);
    if (wanted && !wanted.has(c.campo)) continue;
    if (!f || !isText(f)) skipped.push({ field: c.campo, reason: "not a text field of this task" });
    else if (c.texto.length > (f.maxLength ?? DEFAULT_MAX_LENGTH)) skipped.push({ field: globalId(task, f), reason: "longer than the field allows" });
    else values[f.id] = c.texto;
  }
  if (Object.keys(values).length > 1) await autoVersion(job.tenantId, "before_ai_apply", k.userId);
  const out = Object.keys(values).length ? await patchTask(k, job.tenantId, task.id, { values }) : null;
  return { applied: Object.keys(values).map((v) => `${task.id}/${v}`), skipped, task: out?.task ?? null };
}

// ---------- the copy-paste prompt (port of front/src/checklist/prompts.ts taskPrompt, always Spanish) ----------
const MAX_PROMPT = 12_000;
const RULES = "Reglas: no inventes datos (precios, horarios, direcciones, cifras, clientes). Si te falta un dato, pregúntamelo antes de escribir. Responde en el idioma y con las expresiones del país del negocio, en español sencillo, sin jerga técnica.";

export async function getPrompt(k: KeyCtx, companyId: string, taskRef: string) {
  const c = await companyOfKey(k, companyId);
  const { task, section } = taskWithSection(taskRef);
  const [t] = await getDb().select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, companyId));
  const ctx = (t?.settings as Record<string, unknown> | undefined)?.[CONTEXT_KEY];
  const context = typeof ctx === "string" ? ctx.trim() : "";
  const row = (await rowsOf(companyId)).find((r) => r.itemId === task.id);
  const fields = (task.fields ?? []).filter(isText);
  const saved = fields.filter((f) => row?.values[f.id]?.trim()).map((f) => `- ${es(f.label)}: ${cut(row!.values[f.id]!.trim(), 400)}`);
  const asked = fields.map((f) => `- ${es(f.label)}${es(f.hint) ? ` (${es(f.hint)})` : ""}`);
  const body = [
    `Actúa como experto en presencia en línea para este negocio y ayúdame con una tarea de la sección "${es(section.title)}".`,
    `Negocio: ${c.name || "(sin nombre)"}\n${context ? `Contexto del negocio:\n${cut(context, 3000)}` : "Contexto del negocio: aún no lo escribí."}`,
    `Tarea: ${es(task.title)}${row?.status === "done" ? " (ya está hecha, ayúdame a revisarla)" : ""}`,
    `Por qué importa: ${es(task.why) ?? ""}`,
    `Pasos de referencia:\n${(es(task.steps) ?? []).map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
    asked.length ? `Datos o textos que necesito:\n${asked.join("\n")}` : "",
    saved.length ? `Lo que ya tengo guardado:\n${saved.join("\n")}` : "",
    "Dame: (1) los textos concretos listos para copiar, (2) un paso a paso para hacerlo yo mismo, y (3) la lista de lo que te falta saber de mi negocio.",
    RULES,
  ]
    .filter(Boolean)
    .join("\n\n");
  return { prompt: body.length <= MAX_PROMPT ? body : `${cut(body, MAX_PROMPT - RULES.length - 2)}\n\n${RULES}` };
}
