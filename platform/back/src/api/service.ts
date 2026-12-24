// What the public API and the MCP server read. One module so /api/v1 and /api/mcp share every query.
import { and, asc, desc, eq, gte, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Entitlements } from "../billing/plans.js";
import { loadCatalogue, type RawTask, resolve, splitLang, text } from "./catalogue.js";
import { getDb } from "../db/client.js";
import { withUrls } from "../media/public-files.js";
import { apiUsage, checklistFiles, checklistProgress, jobs, jobSteps, tenants, memberships } from "../db/schema.js";
import { config } from "../config.js";
import { KIT_ITEM, KIT_SLOTS, targetOf } from "./kit-slots.js";
import { notFound } from "../errors.js";
import { whyNot } from "./profile-rules.js";
import { listDecisions } from "./decisions.js";
import { CONTEXT_KEY } from "../routes/checklist.routes.js";

/** The authenticated key: who, what it may reach and what the plan allows. */
export type KeyCtx = { id: string; userId: string; isAdmin: boolean; tenantId: string | null; scopes: string[]; name: string; ent: Entitlements; /** An OAuth token on a plan without MCP: only the profile wizard tools. */ wizardOnly?: boolean };

/** Daily requests of an OAuth token on a plan without MCP (profile wizard only). */
export const WIZARD_DAILY_REQUESTS = 200;
const PROFILE_ITEM = "business-profile";
const PLAN_WORKFLOW = "presence-plan";

export const Company = z.object({ id: z.uuid(), name: z.string(), role: z.enum(["owner", "editor"]) });
export const Status = z.enum(["pending", "done", "na"]);
const Fit = { applies: z.boolean().describe("False when the business profile rules the task out (then status is na unless done)"), whyNot: z.string().nullable() };
export const TaskSummary = z.object({ id: z.string(), name: z.string(), section: z.string(), title: z.string(), priority: z.string(), status: Status, ...Fit });
export const FileView = z.object({ id: z.uuid(), target: z.string().describe('"kit:<slot>" or "task/field"'), name: z.string(), mime: z.string(), size: z.number(), createdAt: z.date(), publicUrl: z.string().nullable().describe("Versioned public link (never changes) when the target is a public image, else null"), latestUrl: z.string().nullable().describe("Stable link that always serves the newest file of a single-file public target, else null") });
/** `type` text, file (upload_file with the field) or kit (lives in the brand kit: `kit` lists its slots, `kitSlot` is the first; files go with upload_file "kit:<slot>", text with set_brand_kit). */
const FieldValue = z.object({ id: z.string(), name: z.string(), value: z.string().nullable(), type: z.enum(["text", "file", "kit"]), kit: z.array(z.string()).optional(), kitSlot: z.string().optional(), copy: z.boolean().optional().describe("Public copy: also written in the company's other languages (set_fields with `field@lang`)"), translations: z.record(z.string(), z.string()).optional().describe("Copy fields: the value in each other language, by language id"), files: z.array(FileView).optional().describe("Kit fields: the files held by their kit slots; value holds the text of a text kit slot") });
/** A task's progress: values keyed by the field id inside the task, `fields` with the global id and name of each. */
export const TaskState = z.object({ id: z.string(), name: z.string(), status: Status, ...Fit, note: z.string().nullable(), values: z.record(z.string(), z.string()), fields: z.array(FieldValue) });
export const SectionState = z.object({ id: z.string(), name: z.string(), tasks: z.array(TaskState) });
export const TaskDetail = TaskSummary.extend({
  files: z.array(FileView),
  description: z.string(),
  why: z.string(),
  steps: z.array(z.string()),
  stepDetails: z.array(z.string()).describe("The longer text of each step, same order as steps; may hold conditions the step line leaves out"),
  note: z.string().nullable(),
  values: z.record(z.string(), z.string()),
  fields: z.array(FieldValue),
});
export const Plan = z.object({ jobId: z.uuid(), createdAt: z.date(), output: z.unknown() });
export const Usage = z.object({ serverVersion: z.string(), today: z.number(), month: z.number(), dailyLimit: z.number().nullable(), note: z.string().optional() });

type T<V = string> = { es?: V; en?: V };
const en = <V>(t: T<V> | undefined): V | undefined => text(t, "en");
const tasks = () => loadCatalogue().flatMap((s) => s.items.map((i) => ({ ...i, section: en(s.title) ?? s.id, sectionId: s.id })));

/** What the business profile says about a task: whether it applies, and the status as the portal counts it (a ruled-out task is na until done). */
const fitOf = (profile: Record<string, string> | undefined, sectionId: string, taskId: string, saved?: z.infer<typeof Status>) => {
  const why = whyNot(profile, sectionId, taskId);
  return { applies: !why, whyNot: why, status: why && saved !== "done" ? ("na" as const) : (saved ?? ("pending" as const)) };
};
const profileOf = (rows: { itemId: string; values: Record<string, string> }[]) => rows.find((r) => r.itemId === PROFILE_ITEM)?.values;

/** The companies the key reaches: the user's current memberships (every active company for the platform admin); a company key reaches only its own. */
export async function companiesOfKey(k: KeyCtx) {
  const db = getDb();
  const rows = k.isAdmin
    ? (await db.select({ id: tenants.id, name: tenants.name }).from(tenants).where(eq(tenants.paused, false)).orderBy(asc(tenants.createdAt))).map((c) => ({ ...c, role: "owner" as const }))
    : await db
        .select({ id: tenants.id, name: tenants.name, role: memberships.role })
        .from(memberships)
        .innerJoin(tenants, eq(tenants.id, memberships.tenantId))
        .where(eq(memberships.userId, k.userId))
        .orderBy(asc(memberships.createdAt));
  return k.tenantId ? rows.filter((c) => c.id === k.tenantId) : rows;
}

/** One company the key reaches, or 404 (the same answer for one that does not exist). */
export async function companyOfKey(k: KeyCtx, id: string) {
  const c = (await companiesOfKey(k)).find((x) => x.id === id);
  if (!c) throw notFound("Empresa");
  return c;
}

const progressOf = (tenantId: string) =>
  getDb()
    .select({ itemId: checklistProgress.itemId, status: checklistProgress.status, note: checklistProgress.note, values: checklistProgress.values })
    .from(checklistProgress)
    .where(eq(checklistProgress.tenantId, tenantId));

/** The files uploaded to a task's fields (or to the brand kit), `target` as `task/field` or `kit:<slot>`. */
export async function filesOf(tenantId: string, itemId: string) {
  const rows = await getDb()
    .select({ id: checklistFiles.id, fieldId: checklistFiles.fieldId, name: checklistFiles.name, mime: checklistFiles.mime, size: checklistFiles.size, createdAt: checklistFiles.createdAt })
    .from(checklistFiles)
    .where(and(eq(checklistFiles.tenantId, tenantId), eq(checklistFiles.itemId, itemId), isNull(checklistFiles.deletedAt)))
    .orderBy(asc(checklistFiles.createdAt));
  return (await withUrls(tenantId, rows.map((f) => ({ ...f, itemId })))).map(({ id, fieldId, name, mime, size, createdAt, publicUrl, latestUrl }) => ({ id, name, mime, size, createdAt, target: targetOf(itemId, fieldId), publicUrl, latestUrl }));
}

export async function getProfile(k: KeyCtx, id: string) {
  const c = await companyOfKey(k, id);
  const rows = await progressOf(id);
  return { ...c, profile: rows.find((r) => r.itemId === PROFILE_ITEM)?.values ?? {} };
}

// Defined here, not in decisions.ts, which imports this module: a schema used at load time must not sit in an import cycle.
export const DecisionView = z.object({ id: z.uuid(), at: z.date(), title: z.string(), body: z.string(), status: z.enum(["decided", "proposed", "rejected"]), createdBy: z.string(), updatedAt: z.date() });
export const DecisionsList = z.array(DecisionView);
export const BusinessFacts = z.object({
  name: z.string(),
  context: z.string(),
  facts: z.array(z.object({ task: z.string(), section: z.string(), values: z.record(z.string(), z.string()) })),
  decisions: DecisionsList.describe("The latest 20 decisions the business recorded and why, newest first"),
});

/** Everything the business saved, once, readable by its assistant: the free-text context and each task's field values. */
export async function getBusinessFacts(k: KeyCtx, id: string) {
  const c = await companyOfKey(k, id);
  const [t] = await getDb().select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, id));
  const context = (t?.settings as Record<string, unknown> | undefined)?.[CONTEXT_KEY];
  const byId = new Map(tasks().map((i) => [i.id, i]));
  const facts = (await progressOf(id)).flatMap((r) => {
    const item = byId.get(r.itemId);
    const labels = new Map(item?.fields?.map((f) => [f.id, en(f.label) ?? f.id]) ?? []);
    // Internal keys of the profile (plan additions, score baseline) are not business facts.
    const entries = Object.entries((r.values ?? {}) as Record<string, string>).filter(([key, v]) => typeof v === "string" && v.trim() && !["plan-add", "baseline"].includes(key));
    if (!item || !entries.length) return [];
    return [{ task: en(item.title) ?? item.id, section: item.section, values: Object.fromEntries(entries.map(([key, v]) => { const [id, lang] = splitLang(key); return [`${labels.get(id) ?? id}${lang ? ` (${lang})` : ""}`, v]; })) }];
  });
  return { name: c.name, context: typeof context === "string" ? context : "", facts, decisions: await listDecisions(id, 20) };
}

/** The latest succeeded presence-plan job's answer, or null. */
export async function getPlan(k: KeyCtx, id: string) {
  await companyOfKey(k, id);
  const db = getDb();
  const [job] = await db
    .select({ id: jobs.id, createdAt: jobs.createdAt })
    .from(jobs)
    .where(and(eq(jobs.tenantId, id), eq(jobs.workflowId, PLAN_WORKFLOW), eq(jobs.status, "succeeded")))
    .orderBy(desc(jobs.createdAt))
    .limit(1);
  if (!job) return null;
  const [step] = await db.select({ output: jobSteps.output }).from(jobSteps).where(and(eq(jobSteps.jobId, job.id), eq(jobSteps.stepId, "write")));
  return { jobId: job.id, createdAt: job.createdAt, output: step?.output ?? null };
}

export async function listTasks(k: KeyCtx, id: string, status?: z.infer<typeof Status>, section?: string, applies?: boolean) {
  await companyOfKey(k, id);
  const rows = await progressOf(id);
  const by = new Map(rows.map((r) => [r.itemId, r]));
  const all = tasks().map((i) => ({ id: i.id, name: i.name, section: i.section, title: en(i.title) ?? i.id, priority: i.priority, ...fitOf(profileOf(rows), i.sectionId, i.id, by.get(i.id)?.status) }));
  const sectionId = section ? resolve("section", section).node.id : undefined;
  const ids = sectionId ? new Set(tasks().filter((i) => i.sectionId === sectionId).map((i) => i.id)) : undefined;
  return all.filter((t) => (!status || t.status === status) && (!ids || ids.has(t.id)) && (applies === undefined || t.applies === applies));
}

type Progress = Awaited<ReturnType<typeof progressOf>>[number];
/** What the kit fields of a task show: the brand kit's text values and files (the kit is another reserved task). */
type Kit = { values: Record<string, string>; files: Awaited<ReturnType<typeof filesOf>> };
const kitOf = async (id: string, rows: Progress[], list: RawTask[]): Promise<Kit> => ({
  values: rows.find((r) => r.itemId === KIT_ITEM)?.values ?? {},
  files: list.some((t) => t.fields?.some((f) => !f.retired && f.kit?.length)) ? await filesOf(id, KIT_ITEM) : [],
});
const kitField = (f: { kit?: string[] }, kit: Kit | undefined, own?: string) => {
  const slots = f.kit ?? [];
  const text = slots.find((s) => KIT_SLOTS[s]?.kind !== "file" && kit?.values[s]?.trim());
  return { value: own ?? (text ? kit!.values[text]! : null), files: (kit?.files ?? []).filter((x) => slots.some((s) => x.target === `kit:${s}`)) };
};
const translationsOf = (id: string, values: Record<string, string> = {}) => Object.fromEntries(Object.entries(values).filter(([k]) => k.startsWith(`${id}@`)).map(([k, v]) => [k.slice(id.length + 1), v]));
const stateOf = (t: RawTask, sectionId: string, profile: Record<string, string> | undefined, p?: Progress, kit?: Kit): z.infer<typeof TaskState> => ({
  id: t.id,
  name: t.name,
  ...fitOf(profile, sectionId, t.id, p?.status),
  note: p?.note ?? null,
  values: p?.values ?? {},
  fields: (t.fields ?? []).filter((f) => !f.retired).map((f) => ({ id: `${t.id}/${f.id}`, name: f.name, value: p?.values[f.id] ?? null, type: f.kit?.length ? ("kit" as const) : f.type === "file" ? ("file" as const) : ("text" as const), ...(f.kit?.length && { kit: f.kit, kitSlot: f.kit[0], ...kitField(f, kit, p?.values[f.id]) }), ...(f.copy && { copy: true, translations: translationsOf(f.id, p?.values) }) })),
});

export async function getSection(k: KeyCtx, id: string, sectionRef: string) {
  await companyOfKey(k, id);
  const section = resolve("section", sectionRef).node;
  const rows = await progressOf(id);
  const by = new Map(rows.map((r) => [r.itemId, r]));
  const kit = await kitOf(id, rows, section.items);
  return { id: section.id, name: section.name, tasks: section.items.filter((t) => !t.retired).map((t) => stateOf(t, section.id, profileOf(rows), by.get(t.id), kit)) };
}

export async function getTask(k: KeyCtx, id: string, taskId: string) {
  await companyOfKey(k, id);
  const i = tasks().find((x) => x.id === resolve("task", taskId).node.id)!;
  const rows = await progressOf(id);
  const p = rows.find((r) => r.itemId === i.id);
  return {
    id: i.id,
    name: i.name,
    section: i.section,
    title: en(i.title) ?? i.id,
    priority: i.priority,
    ...fitOf(profileOf(rows), i.sectionId, i.id, p?.status),
    description: en(i.description) ?? "",
    why: en(i.why) ?? "",
    steps: en(i.steps) ?? [],
    stepDetails: en(i.stepDetails) ?? [],
    note: p?.note ?? null,
    values: p?.values ?? {},
    fields: stateOf(i, i.sectionId, undefined, p, await kitOf(id, rows, [i])).fields,
    files: await filesOf(id, i.id),
  };
}

export async function getUsage(k: KeyCtx) {
  const now = new Date();
  const month = `${now.toISOString().slice(0, 7)}-01`;
  const today = now.toISOString().slice(0, 10);
  const rows = await getDb()
    .select({ day: apiUsage.day, requests: apiUsage.requests })
    .from(apiUsage)
    .where(and(eq(apiUsage.keyId, k.id), gte(apiUsage.day, month)));
  return {
    serverVersion: config.APP_VERSION,
    today: rows.find((r) => r.day === today)?.requests ?? 0,
    month: rows.reduce((n, r) => n + r.requests, 0),
    dailyLimit: k.wizardOnly ? WIZARD_DAILY_REQUESTS : k.ent.limits.apiDailyRequests,
    ...(k.wizardOnly && { note: "Your plan allows only the profile wizard: create your company and answer the profile questions. Other plans unlock the rest of the guide." }),
  };
}

