// What the public API and the MCP server read. One module so /api/v1 and /api/mcp share every query.
import { readFileSync } from "node:fs";
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { z } from "zod";
import type { Entitlements } from "../billing/plans.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { apiUsage, checklistProgress, jobs, jobSteps, tenants, memberships } from "../db/schema.js";
import { notFound } from "../errors.js";
import { CONTEXT_KEY } from "../routes/checklist.routes.js";

/** The authenticated key: who, what it may reach and what the plan allows. */
export type KeyCtx = { id: string; userId: string; isAdmin: boolean; companyIds: string[] | null; ent: Entitlements };

const PROFILE_ITEM = "perfil-negocio";
const PLAN_WORKFLOW = "presence-plan";

export const Company = z.object({ id: z.uuid(), name: z.string(), role: z.enum(["owner", "editor"]) });
export const Status = z.enum(["pending", "done", "na"]);
export const TaskSummary = z.object({ id: z.string(), section: z.string(), title: z.string(), priority: z.string(), status: Status });
export const TaskDetail = TaskSummary.extend({
  description: z.string(),
  why: z.string(),
  steps: z.array(z.string()),
  note: z.string().nullable(),
  values: z.record(z.string(), z.string()),
});
export const Plan = z.object({ jobId: z.uuid(), createdAt: z.date(), output: z.unknown() });
export const Usage = z.object({ today: z.number(), month: z.number(), dailyLimit: z.number().nullable() });

type T<V = string> = { es?: V; en?: V };
type Item = {
  id: string;
  title: T;
  why?: T;
  description?: T;
  steps?: T<string[]>;
  priority: string;
  fields?: { id: string; label: T }[];
};
type Catalogue = { id: string; title: T; items: Item[] }[];
/** The API speaks English; a text without an English version falls back to Spanish. */
const en = <V>(t: T<V> | undefined): V | undefined => t?.en ?? t?.es;
let catalogue: Catalogue | undefined;
const tasks = () => {
  catalogue ??= JSON.parse(readFileSync(config.CATALOGUE_FILE, "utf8")) as Catalogue;
  return catalogue.flatMap((s) => s.items.map((i) => ({ ...i, section: en(s.title) ?? s.id })));
};

/** The companies the key reaches: the user's current memberships (every active company for the platform admin), narrowed to the key's list. */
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
  const ids = k.companyIds;
  return ids?.length ? rows.filter((c) => ids.includes(c.id)) : rows;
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

export async function getProfile(k: KeyCtx, id: string) {
  const c = await companyOfKey(k, id);
  const rows = await progressOf(id);
  return { ...c, profile: rows.find((r) => r.itemId === PROFILE_ITEM)?.values ?? {} };
}

export const BusinessFacts = z.object({
  name: z.string(),
  context: z.string(),
  facts: z.array(z.object({ task: z.string(), section: z.string(), values: z.record(z.string(), z.string()) })),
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
    return [{ task: en(item.title) ?? item.id, section: item.section, values: Object.fromEntries(entries.map(([key, v]) => [labels.get(key) ?? key, v])) }];
  });
  return { name: c.name, context: typeof context === "string" ? context : "", facts };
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

export async function listTasks(k: KeyCtx, id: string, status?: z.infer<typeof Status>) {
  await companyOfKey(k, id);
  const by = new Map((await progressOf(id)).map((r) => [r.itemId, r]));
  const all = tasks().map((i) => ({ id: i.id, section: i.section, title: en(i.title) ?? i.id, priority: i.priority, status: by.get(i.id)?.status ?? ("pending" as const) }));
  return status ? all.filter((t) => t.status === status) : all;
}

export async function getTask(k: KeyCtx, id: string, taskId: string) {
  await companyOfKey(k, id);
  const i = tasks().find((x) => x.id === taskId);
  if (!i) throw notFound("Tarea");
  const p = (await progressOf(id)).find((r) => r.itemId === taskId);
  return {
    id: i.id,
    section: i.section,
    title: en(i.title) ?? i.id,
    priority: i.priority,
    status: p?.status ?? ("pending" as const),
    description: en(i.description) ?? "",
    why: en(i.why) ?? "",
    steps: en(i.steps) ?? [],
    note: p?.note ?? null,
    values: p?.values ?? {},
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
    today: rows.find((r) => r.day === today)?.requests ?? 0,
    month: rows.reduce((n, r) => n + r.requests, 0),
    dailyLimit: k.ent.limits.apiDailyRequests,
  };
}

