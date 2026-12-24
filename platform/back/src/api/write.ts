// Writes of the public API (/api/v1, MCP): task status, note and field values, with validation, history and ETags.
// Every changed value, status or note is one row of dsm_changes; the portal shows them and can undo them.
import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { type RawField, type RawTask, type Resolved, DEFAULT_MAX_LENGTH, resolve, splitLang } from "./catalogue.js";
import { otherLanguages } from "./profile-rules.js";
import { companyOfKey, getSection, getTask, type KeyCtx, Status } from "./service.js";
import { getDb } from "../db/client.js";
import { CHANGE_KINDS, changes, checklistProgress, idempotency, oauthClients, oauthConnections } from "../db/schema.js";
import { AppError } from "../errors.js";
import { emit } from "../webhooks/webhooks.js";

export const NOTE_MAX = 4000;
const IDEMPOTENCY_MS = 24 * 3600_000;

export const Patch = z.strictObject({
  status: Status.optional(),
  note: z.string().nullable().optional(),
  values: z.record(z.string().min(1).max(120), z.string().nullable()).optional(),
});
export type Patch = z.infer<typeof Patch>;
export const SectionPatch = z.strictObject({ tasks: z.record(z.string().min(1).max(80), Patch) });

type Used = Resolved<{ id: string; name: string; aliases?: string[] }>;
export type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
export type Actor = { type: "key" | "connection" | "user"; id: string; label: string };
type State = { status: z.infer<typeof Status>; note: string | null; values: Record<string, string> };

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const fail = (code: string, message: string, status = 400) => new AppError(status, code, message);

/** Hash of what a client can change in a task; the same on GET and on every write response. */
export const etagOf = (t: State) => `"${sha(JSON.stringify([t.status, t.note, Object.entries(t.values).sort(([a], [b]) => (a < b ? -1 : 1))])).slice(0, 32)}"`;
const sameEtag = (header: string, etag: string) => header.split(",").some((h) => h.trim().replace(/^W\//, "") === etag || h.trim() === "*");

export function assertWrite(k: KeyCtx) {
  if (!k.scopes.includes("write")) throw fail("insufficient_scope", "This key or connection can only read. Create a key with write access, or connect again allowing changes.", 403);
}

/** Who is writing: the company key, or the OAuth connection behind the token. */
export async function actorOf(k: KeyCtx): Promise<Actor> {
  if (!k.tenantId) {
    const [c] = await getDb()
      .select({ id: oauthConnections.id, name: oauthClients.name })
      .from(oauthConnections)
      .innerJoin(oauthClients, eq(oauthClients.id, oauthConnections.clientId))
      .where(eq(oauthConnections.apiKeyId, k.id));
    if (c) return { type: "connection", id: c.id, label: c.name };
  }
  return { type: "key", id: k.id, label: k.name };
}

export const globalId = (t: RawTask, f: RawField) => `${t.id}/${f.id}`;
export const fieldsOf = (t: RawTask) => (t.fields ?? []).filter((f) => !f.retired);

/** A field of this task by its id, global id, name or alias. */
export function findField(t: RawTask, ref: string): Resolved<RawField> | undefined {
  const r = ref.trim().toLowerCase();
  const fs = fieldsOf(t);
  const hit = (via: Used["via"], f?: RawField) => (f ? { node: f, via } : undefined);
  return hit("id", fs.find((f) => f.id === r || globalId(t, f) === r)) ?? hit("name", fs.find((f) => f.name === r)) ?? hit("alias", fs.find((f) => f.aliases?.includes(r)));
}

/** A `field@lang` write: only public copy, only in the company's other languages (its profile, read once per request into `langs`). */
export async function checkLang(db: Pick<Tx, "select">, tenantId: string, lang: string, copy: boolean | undefined, label: string, langs: { list?: string[] }) {
  if (!copy) throw fail("not_translatable", `${label} is not public copy, so it has no other languages (only fields with "copy": true do).`);
  if (!langs.list) {
    const [p] = await db.select({ values: checklistProgress.values }).from(checklistProgress).where(and(eq(checklistProgress.tenantId, tenantId), eq(checklistProgress.itemId, "business-profile")));
    langs.list = otherLanguages(p?.values);
  }
  if (!langs.list.includes(lang)) throw fail("unknown_language", `"${lang}" is not one of the company's other languages (${langs.list.join(", ") || "none yet"}). Add it to the profile's "languages" first.`);
}

export type Log = { kind: (typeof CHANGE_KINDS)[number]; fieldId: string | null; oldValue: string | null; newValue: string | null };

/** Validates one task's patch against the stored row and writes it (all inside the caller's transaction). */
async function applyPatch(tx: Tx, tenantId: string, task: RawTask, p: Patch, who: { actor: Actor; userId: string; ifMatch?: string }, used: Used[]): Promise<Log[]> {
  // shortcut: a task with no row yet is not locked, so two first writes at once can both pass If-Match; the upsert still keeps one row.
  const [row] = await tx
    .select()
    .from(checklistProgress)
    .where(and(eq(checklistProgress.tenantId, tenantId), eq(checklistProgress.itemId, task.id)))
    .for("update");
  const cur: State = { status: row?.status ?? "pending", note: row?.note ?? null, values: row?.values ?? {} };
  if (who.ifMatch && !sameEtag(who.ifMatch, etagOf(cur))) throw fail("precondition_failed", "The task changed since you read it. Read it again and retry.", 412);
  const next: State = { ...cur, values: { ...cur.values } };
  const log: Log[] = [];

  if (p.status && p.status !== cur.status) {
    next.status = p.status;
    log.push({ kind: "status", fieldId: null, oldValue: cur.status, newValue: p.status });
  }
  if (p.note !== undefined) {
    const note = p.note?.trim() || null;
    if (note && note.length > NOTE_MAX) throw fail("too_long", `The note is too long (${note.length} characters, maximum ${NOTE_MAX}).`);
    if (note !== cur.note) {
      next.note = note;
      log.push({ kind: "note", fieldId: null, oldValue: cur.note, newValue: note });
    }
  }
  const seen = new Set<string>();
  const langs: { list?: string[] } = {};
  for (const [fullRef, v] of Object.entries(p.values ?? {})) {
    const [ref, lang] = splitLang(fullRef);
    const hit = findField(task, ref);
    if (!hit) {
      const valid = fieldsOf(task).map((f) => `${globalId(task, f)} (${f.name})`).join(", ");
      throw fail("unknown_field", `Unknown field "${ref}" in task ${task.id}. Valid fields: ${valid || "none"}.`);
    }
    used.push(hit);
    const f = hit.node;
    const key = lang ? `${f.id}@${lang}` : f.id;
    const label = `${globalId(task, f)}${lang ? `@${lang}` : ""} (${f.name})`;
    if (seen.has(key)) throw fail("duplicate_field", `Field ${label} appears twice in the request.`);
    seen.add(key);
    if (lang) await checkLang(tx, tenantId, lang, f.copy, `Field ${label}`, langs);
    if (f.kit?.length) throw fail("not_writable", `Field ${label} is part of the brand kit and cannot be set here. Use the brand kit instead.`);
    if (f.type === "file") throw fail("not_writable", `Field ${label} holds files and cannot be set here (uploading files through the API comes later).`);
    const max = f.maxLength ?? DEFAULT_MAX_LENGTH;
    if (v !== null && v.length > max) throw fail("too_long", `Field ${label} is too long (${v.length} characters, maximum ${max}).`);
    const val = v?.trim() || null;
    const old = cur.values[key] ?? null;
    if (val === old) continue;
    if (val === null) delete next.values[key];
    else next.values[key] = val;
    log.push({ kind: "value", fieldId: `${globalId(task, f)}${lang ? `@${lang}` : ""}`, oldValue: old, newValue: val });
  }
  if (!log.length) return log;
  const set = { status: next.status, note: next.note, values: next.values, updatedBy: who.userId, updatedAt: new Date() };
  await tx.insert(checklistProgress).values({ tenantId, itemId: task.id, ...set }).onConflictDoUpdate({ target: [checklistProgress.tenantId, checklistProgress.itemId], set });
  await tx.insert(changes).values(log.map((l) => ({ ...l, tenantId, taskId: task.id, actorType: who.actor.type, actorId: who.actor.id, actorLabel: who.actor.label })));
  return log;
}

/** Tells the company's webhooks that a task changed (after the write is committed). */
export const announce = (tenantId: string, task: { id: string; name: string }, source: "api" | "portal", log: Log[]) => (log.length ? emit(tenantId, "task.updated", { task: task.id, name: task.name, source, changes: log.map((l) => ({ kind: l.kind, field: l.fieldId, old: l.kind === "context" ? null : l.oldValue, new: l.kind === "context" ? null : l.newValue })) }) : undefined);

/** PATCH a task: only what is sent changes, null clears. Returns the task as read after the write. */
export async function patchTask(k: KeyCtx, companyId: string, taskRef: string, patch: Patch, ifMatch?: string) {
  assertWrite(k);
  await companyOfKey(k, companyId);
  const t = resolve("task", taskRef);
  const used: Used[] = [t];
  const actor = await actorOf(k);
  const log = await getDb().transaction((tx) => applyPatch(tx, companyId, t.node, patch, { actor, userId: k.userId, ifMatch }, used));
  await announce(companyId, t.node, "api", log);
  return { used, task: await getTask(k, companyId, t.node.id) };
}

/** PUT one field by its global id, name or alias. */
export async function putField(k: KeyCtx, companyId: string, fieldRef: string, value: string | null, ifMatch?: string) {
  const [ref, lang] = splitLang(fieldRef);
  const f = resolve("field", ref);
  const out = await patchTask(k, companyId, f.node.taskId, { values: { [lang ? `${f.node.id}@${lang}` : f.node.id]: value } }, ifMatch);
  return { ...out, used: [f, ...out.used] };
}

/** PATCH several tasks of a section in one transaction: if any is invalid, none is written. */
export async function patchSection(k: KeyCtx, companyId: string, sectionRef: string, body: z.infer<typeof SectionPatch>) {
  assertWrite(k);
  await companyOfKey(k, companyId);
  const s = resolve("section", sectionRef);
  const used: Used[] = [s];
  const actor = await actorOf(k);
  const done: [RawTask, Log[]][] = [];
  await getDb().transaction(async (tx) => {
    for (const [ref, patch] of Object.entries(body.tasks)) {
      const t = resolve("task", ref);
      if (!s.node.items.includes(t.node)) throw fail("unknown_task", `Task "${ref}" is not in section ${s.node.id}. Its tasks: ${s.node.items.map((i) => `${i.id} (${i.name})`).join(", ")}.`);
      used.push(t);
      done.push([t.node, await applyPatch(tx, companyId, t.node, patch, { actor, userId: k.userId }, used)]);
    }
  });
  for (const [t, log] of done) await announce(companyId, t, "api", log);
  return { used, section: await getSection(k, companyId, s.node.id) };
}

export type Stored = { status: number; body: unknown; headers: Record<string, string> };

/** Same user + Idempotency-Key + request within 24 hours answers what the first one did; the same key with another request is 422. */
export async function idempotent(k: KeyCtx, key: string | undefined, request: string, run: () => Promise<Stored>): Promise<Stored> {
  if (!key) return run();
  const db = getDb();
  const hash = sha(request);
  const [row] = await db.select().from(idempotency).where(and(eq(idempotency.userId, k.userId), eq(idempotency.key, key)));
  if (row && row.createdAt.getTime() > Date.now() - IDEMPOTENCY_MS) {
    if (row.requestHash !== hash) throw fail("idempotency_key_reused", "This Idempotency-Key was already used with a different request.", 422);
    return row.response as Stored;
  }
  const out = await run();
  const set = { requestHash: hash, response: out, createdAt: new Date() };
  await db.insert(idempotency).values({ userId: k.userId, key, ...set }).onConflictDoUpdate({ target: [idempotency.userId, idempotency.key], set });
  return out;
}
