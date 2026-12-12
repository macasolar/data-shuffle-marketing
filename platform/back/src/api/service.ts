// What the public API and the MCP server read. One module so /api/v1 and /api/mcp share every query.
import { readFileSync } from "node:fs";
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { z } from "zod";
import type { Entitlements } from "../billing/plans.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { apiUsage, checklistProgress, jobs, jobSteps, tenants, memberships } from "../db/schema.js";
import { notFound } from "../errors.js";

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

type Item = {
  id: string;
  title: { es: string };
  why?: { es?: string };
  description?: { es?: string };
  steps?: { es?: string[] };
  priority: string;
};
type Catalogue = { id: string; title: { es: string }; items: Item[] }[];
let catalogue: Catalogue | undefined;
const tasks = () => {
  catalogue ??= JSON.parse(readFileSync(config.CATALOGUE_FILE, "utf8")) as Catalogue;
  return catalogue.flatMap((s) => s.items.map((i) => ({ ...i, section: s.title.es })));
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
  const all = tasks().map((i) => ({ id: i.id, section: i.section, title: i.title.es, priority: i.priority, status: by.get(i.id)?.status ?? ("pending" as const) }));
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
    title: i.title.es,
    priority: i.priority,
    status: p?.status ?? ("pending" as const),
    description: i.description?.es ?? "",
    why: i.why?.es ?? "",
    steps: i.steps?.es ?? [],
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

