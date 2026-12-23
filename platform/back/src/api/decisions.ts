// The decisions log: what the business decided and why. Every write is one dsm_changes row (kind "decision", the
// decision id as fieldId, old and new as JSON of {title, body, status}); the snapshot of a version carries them too.
import { and, desc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { record } from "./history.js";
import { companyOfKey, type KeyCtx } from "./service.js";
import { actorOf, assertWrite, type Actor, type Tx } from "./write.js";
import { getDb } from "../db/client.js";
import { DECISION_STATUSES, decisions } from "../db/schema.js";
import { notFound } from "../errors.js";

export const DECISIONS_TASK = "decisions";
export const Status = z.enum(DECISION_STATUSES);
const Title = z.string().trim().min(1).max(200);
const Body = z.string().trim().max(5000);
export const DecisionBody = z.strictObject({ title: Title, body: Body.default(""), status: Status.default("decided") });
export const DecisionPatch = z.strictObject({ title: Title.optional(), body: Body.optional(), status: Status.optional() });
type Row = typeof decisions.$inferSelect;
type Fields = { title: string; body: string; status: (typeof DECISION_STATUSES)[number] };

const view = (r: Row) => ({ id: r.id, at: r.at, title: r.title, body: r.body, status: r.status, createdBy: r.createdByLabel, updatedAt: r.updatedAt });
const json = (f: Fields) => JSON.stringify({ title: f.title, body: f.body, status: f.status });
const live = (tenantId: string) => and(eq(decisions.tenantId, tenantId), isNull(decisions.deletedAt));

export async function listDecisions(tenantId: string, limit = 200) {
  const rows = await getDb().select().from(decisions).where(live(tenantId)).orderBy(desc(decisions.at), desc(decisions.id)).limit(limit);
  return rows.map(view);
}

export async function createDecision(tenantId: string, actor: Actor, f: z.infer<typeof DecisionBody>) {
  return getDb().transaction(async (tx) => {
    const [r] = await tx.insert(decisions).values({ tenantId, ...f, createdByType: actor.type, createdById: actor.id, createdByLabel: actor.label }).returning();
    await record(tx, tenantId, DECISIONS_TASK, actor, [{ kind: "decision", fieldId: r!.id, oldValue: null, newValue: json(r!) }]);
    return view(r!);
  });
}

export async function updateDecision(tenantId: string, actor: Actor, id: string, p: z.infer<typeof DecisionPatch>) {
  return getDb().transaction(async (tx) => {
    const [old] = await tx.select().from(decisions).where(and(live(tenantId), eq(decisions.id, id))).for("update");
    if (!old) throw notFound("Decisión");
    const next = { title: p.title ?? old.title, body: p.body ?? old.body, status: p.status ?? old.status };
    if (json(next) === json(old)) return view(old);
    const [r] = await tx.update(decisions).set({ ...next, updatedAt: new Date() }).where(eq(decisions.id, id)).returning();
    await record(tx, tenantId, DECISIONS_TASK, actor, [{ kind: "decision", fieldId: id, oldValue: json(old), newValue: json(next) }]);
    return view(r!);
  });
}

export async function deleteDecision(tenantId: string, actor: Actor, id: string) {
  await getDb().transaction(async (tx) => {
    const [old] = await tx.update(decisions).set({ deletedAt: new Date() }).where(and(live(tenantId), eq(decisions.id, id))).returning();
    if (!old) throw notFound("Decisión");
    await record(tx, tenantId, DECISIONS_TASK, actor, [{ kind: "decision", fieldId: id, oldValue: json(old), newValue: null }]);
  });
}

/** What a restore does for one decision: gone (after null), or back with the saved text (undeleted or edited). */
export async function restoreDecision(tx: Tx, tenantId: string, actor: Actor, id: string, before: string | null, after: string | null) {
  const set = after === null ? { deletedAt: new Date() } : { ...(JSON.parse(after) as Fields), deletedAt: null, updatedAt: new Date() };
  const hit = await tx.update(decisions).set(set).where(and(eq(decisions.id, id), eq(decisions.tenantId, tenantId))).returning({ id: decisions.id });
  if (hit.length) await record(tx, tenantId, DECISIONS_TASK, actor, [{ kind: "decision", fieldId: id, oldValue: before, newValue: after }]);
  return hit.length;
}

// ---------- public API and MCP ----------
export async function listFor(k: KeyCtx, companyId: string) {
  await companyOfKey(k, companyId);
  return listDecisions(companyId);
}
export async function addFor(k: KeyCtx, companyId: string, body: z.infer<typeof DecisionBody>) {
  assertWrite(k);
  await companyOfKey(k, companyId);
  return createDecision(companyId, await actorOf(k), body);
}
export async function updateFor(k: KeyCtx, companyId: string, id: string, p: z.infer<typeof DecisionPatch>) {
  assertWrite(k);
  await companyOfKey(k, companyId);
  return updateDecision(companyId, await actorOf(k), id, p);
}
export async function removeFor(k: KeyCtx, companyId: string, id: string) {
  assertWrite(k);
  await companyOfKey(k, companyId);
  return deleteDecision(companyId, await actorOf(k), id);
}
