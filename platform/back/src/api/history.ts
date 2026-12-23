// History and versions of a company's guide: who changed what (dsm_changes, written by every path), the retention
// window of the owner's plan, saved versions (dsm_versions) to compare and restore, and the daily purge.
import { and, count, desc, eq, gte, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { allFields, type Lang, loadCatalogue, resolve, text } from "./catalogue.js";
import { DECISIONS_TASK, restoreDecision } from "./decisions.js";
import { KIT_ITEM, KIT_SLOTS } from "./kit-slots.js";
import type { Actor, Log, Tx } from "./write.js";
import { entitlementsOf, ownerOf } from "../billing/plans.js";
import { getDb } from "../db/client.js";
import { changes, checklistFiles, decisions, checklistProgress, tenants, users, type VersionSnapshot, versions, VERSION_KINDS } from "../db/schema.js";
import { AppError, notFound } from "../errors.js";
import { eraseChecklistFile } from "../media/checklist-files.js";
import { CONTEXT_KEY } from "../routes/checklist.routes.js";
import { emit } from "../webhooks/webhooks.js";

export const MAX_MANUAL_VERSIONS = 200;
const DAY = 86_400_000;
type Kind = (typeof VERSION_KINDS)[number];
type State = { status: string; note: string | null; values: Record<string, string> };

export const userActor = (a: { id: string; email: string }): Actor => ({ type: "user", id: a.id, label: a.email });

/** One dsm_changes row per entry. */
export const record = async (tx: Pick<Tx, "insert">, tenantId: string, taskId: string, actor: Actor, log: Log[]) => {
  if (log.length) await tx.insert(changes).values(log.map((l) => ({ ...l, tenantId, taskId, actorType: actor.type, actorId: actor.id, actorLabel: actor.label })));
};

/** What changed in one task between two states (status, note, and each field); field ids are global (`task/field`). */
export function diffTask(taskId: string, old: State, next: State): Log[] {
  const log: Log[] = [];
  if (old.status !== next.status) log.push({ kind: "status", fieldId: null, oldValue: old.status, newValue: next.status });
  if (old.note !== next.note) log.push({ kind: "note", fieldId: null, oldValue: old.note, newValue: next.note });
  for (const k of [...new Set([...Object.keys(old.values), ...Object.keys(next.values)])].sort()) {
    const [a, b] = [old.values[k] ?? null, next.values[k] ?? null];
    if (a !== b) log.push({ kind: "value", fieldId: `${taskId}/${k}`, oldValue: a, newValue: b });
  }
  return log;
}

/** The business context lives in tenant settings; changing it writes one history row. Returns the old text. */
export async function writeContext(tx: Tx, tenantId: string, next: string, actor: Actor): Promise<{ old: string; changed: boolean }> {
  const [t] = await tx.select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, tenantId)).for("update");
  if (!t) throw notFound("Cliente");
  const c = t.settings[CONTEXT_KEY];
  const old = typeof c === "string" ? c : "";
  if (old === next) return { old, changed: false };
  // Merged into settings so the other keys (Metricool, site, WhatsApp) stay as they are.
  await tx.update(tenants).set({ settings: sql`${tenants.settings} || ${JSON.stringify({ [CONTEXT_KEY]: next })}::jsonb` }).where(eq(tenants.id, tenantId));
  await record(tx, tenantId, "context", actor, [{ kind: "context", fieldId: null, oldValue: old || null, newValue: next || null }]);
  return { old, changed: true };
}

// ---------- retention ----------
/** Rows older than this are hidden and purged: the company owner's plan decides; null = keep everything. */
export async function historyCutoff(tenantId: string, now = Date.now()): Promise<Date | null> {
  const owner = await ownerOf(tenantId);
  const days = owner ? ((await entitlementsOf(owner)).limits.historyDays ?? null) : 30;
  return days === null ? null : new Date(now - days * DAY);
}

export type ChangeFilter = { before?: Date; since?: Date; actor?: Actor["type"]; limit: number };
/** The company's changes, newest first, inside the retention window. Names are the catalogue's technical names. */
export async function listChanges(tenantId: string, f: ChangeFilter) {
  const cutoff = await historyCutoff(tenantId);
  const from = f.since && (!cutoff || f.since > cutoff) ? f.since : cutoff;
  const rows = await getDb()
    .select()
    .from(changes)
    .where(and(eq(changes.tenantId, tenantId), f.before ? lt(changes.at, f.before) : undefined, from ? gte(changes.at, from) : undefined, f.actor ? eq(changes.actorType, f.actor) : undefined))
    .orderBy(desc(changes.at), desc(changes.id))
    .limit(f.limit);
  const tasks = new Map(loadCatalogue().flatMap((s) => s.items.map((t) => [t.id, t.name] as const)));
  const fields = new Map(allFields().map((x) => [x.id, x.name] as const));
  return rows.map((c) => ({
    id: c.id,
    at: c.at,
    actor: { type: c.actorType, id: c.actorId, label: c.actorLabel },
    taskId: c.taskId,
    taskName: tasks.get(c.taskId) ?? c.taskId,
    fieldId: c.fieldId,
    fieldName: c.fieldId ? (fields.get(c.fieldId) ?? c.fieldId) : null,
    kind: c.kind,
    oldValue: c.oldValue,
    newValue: c.newValue,
    undoneAt: c.undoneAt,
  }));
}

// ---------- versions ----------
export async function snapshotOf(tx: Tx, tenantId: string): Promise<VersionSnapshot> {
  const progress = await tx.select({ itemId: checklistProgress.itemId, status: checklistProgress.status, note: checklistProgress.note, values: checklistProgress.values }).from(checklistProgress).where(eq(checklistProgress.tenantId, tenantId));
  const files = await tx
    .select({ id: checklistFiles.id, itemId: checklistFiles.itemId, fieldId: checklistFiles.fieldId, name: checklistFiles.name })
    .from(checklistFiles)
    .where(and(eq(checklistFiles.tenantId, tenantId), isNull(checklistFiles.deletedAt)));
  const [t] = await tx.select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, tenantId));
  const context = t?.settings[CONTEXT_KEY];
  const decided = await tx.select({ id: decisions.id, title: decisions.title, body: decisions.body, status: decisions.status }).from(decisions).where(and(eq(decisions.tenantId, tenantId), isNull(decisions.deletedAt)));
  return {
    progress: progress.sort((a, b) => (a.itemId < b.itemId ? -1 : 1)),
    files: files.sort((a, b) => (a.id < b.id ? -1 : 1)),
    context: typeof context === "string" ? context : "",
    decisions: decided.sort((a, b) => (a.id < b.id ? -1 : 1)),
  };
}

export type VersionRef = { id: string; name: string; kind: Kind; createdAt: Date };
export async function createVersion(tx: Tx, tenantId: string, kind: Kind, name: string, by: string | null): Promise<VersionRef> {
  const [v] = await tx
    .insert(versions)
    .values({ tenantId, name: name.slice(0, 200), kind, createdBy: by, snapshot: await snapshotOf(tx, tenantId) })
    .returning({ id: versions.id, name: versions.name, kind: versions.kind, createdAt: versions.createdAt });
  return v!;
}
export const announceVersion = (tenantId: string, v: VersionRef) => emit(tenantId, "version.created", { id: v.id, name: v.name, kind: v.kind });

export const AUTO_NAME = { before_plan: "Antes del plan con IA", before_ai_apply: "Antes de aplicar las sugerencias de la IA", monthly: (d: Date) => `Mensual ${d.toISOString().slice(0, 7)}` };

/** An automatic version in its own transaction, then its webhook. */
export async function autoVersion(tenantId: string, kind: "before_plan" | "before_ai_apply", by: string | null) {
  const v = await getDb().transaction((tx) => createVersion(tx, tenantId, kind, AUTO_NAME[kind], by));
  await announceVersion(tenantId, v);
  return v;
}

export async function createManualVersion(tenantId: string, name: string, by: string) {
  const v = await getDb().transaction(async (tx) => {
    const [n] = await tx.select({ n: count() }).from(versions).where(and(eq(versions.tenantId, tenantId), eq(versions.kind, "manual")));
    if ((n?.n ?? 0) >= MAX_MANUAL_VERSIONS) throw new AppError(409, "too_many_versions", `La empresa ya tiene ${MAX_MANUAL_VERSIONS} versiones guardadas. Borra el historial antiguo o espera a que venza.`);
    return createVersion(tx, tenantId, "manual", name, by);
  });
  await announceVersion(tenantId, v);
  const [u] = await getDb().select({ id: users.id, email: users.email }).from(users).where(eq(users.id, by));
  return { ...v, createdBy: u ?? null };
}

export async function listVersions(tenantId: string) {
  const cutoff = await historyCutoff(tenantId);
  const rows = await getDb()
    .select({ id: versions.id, name: versions.name, kind: versions.kind, createdAt: versions.createdAt, by: { id: users.id, email: users.email } })
    .from(versions)
    .leftJoin(users, eq(users.id, versions.createdBy))
    .where(and(eq(versions.tenantId, tenantId), cutoff ? gte(versions.createdAt, cutoff) : undefined))
    .orderBy(desc(versions.createdAt), desc(versions.id));
  return rows.map(({ by, ...v }) => ({ ...v, createdBy: by?.id ? by : null }));
}

/** A version of the company inside the retention window, with its snapshot; 404 otherwise. */
async function versionRow(tenantId: string, id: string) {
  const cutoff = await historyCutoff(tenantId);
  const [v] = await getDb()
    .select()
    .from(versions)
    .where(and(eq(versions.id, id), eq(versions.tenantId, tenantId), cutoff ? gte(versions.createdAt, cutoff) : undefined));
  if (!v) throw notFound("Versión");
  return v;
}

// ---------- comparing ----------
export type Entry = { itemId: string; kind: "value" | "status" | "note" | "file" | "context" | "decision"; key: string | null; fileId?: string; before: string | null; after: string | null };
const blank: State = { status: "pending", note: null, values: {} };

/** What it takes to go from snapshot `a` to snapshot `b`. */
export function diffSnapshots(a: VersionSnapshot, b: VersionSnapshot): Entry[] {
  const out: Entry[] = [];
  const rows = (s: VersionSnapshot) => new Map<string, State>(s.progress.map((r) => [r.itemId, r]));
  const [ra, rb] = [rows(a), rows(b)];
  for (const itemId of [...new Set([...ra.keys(), ...rb.keys()])].sort()) {
    for (const l of diffTask(itemId, ra.get(itemId) ?? blank, rb.get(itemId) ?? blank)) {
      out.push({ itemId, kind: l.kind as Entry["kind"], key: l.fieldId?.slice(itemId.length + 1) ?? null, before: l.oldValue, after: l.newValue });
    }
  }
  const [fa, fb] = [new Map(a.files.map((f) => [f.id, f])), new Map(b.files.map((f) => [f.id, f]))];
  for (const [id, f] of fa) if (!fb.has(id)) out.push({ itemId: f.itemId, kind: "file", key: f.fieldId, fileId: id, before: f.name, after: null });
  for (const [id, f] of fb) if (!fa.has(id)) out.push({ itemId: f.itemId, kind: "file", key: f.fieldId, fileId: id, before: null, after: f.name });
  // A version saved before decisions existed has no list: skip them, so a restore never deletes what it never knew.
  if (a.decisions && b.decisions) {
    const [da, db] = [new Map(a.decisions.map((d) => [d.id, d])), new Map(b.decisions.map((d) => [d.id, d]))];
    const text = (d?: { title: string; body: string; status: string }) => (d ? JSON.stringify({ title: d.title, body: d.body, status: d.status }) : null);
    for (const id of [...new Set([...da.keys(), ...db.keys()])].sort()) {
      const [x, y] = [text(da.get(id)), text(db.get(id))];
      if (x !== y) out.push({ itemId: DECISIONS_TASK, kind: "decision", key: id, before: x, after: y });
    }
  }
  if (a.context !== b.context) out.push({ itemId: "context", kind: "context", key: null, before: a.context || null, after: b.context || null });
  return out;
}

const PSEUDO = {
  brand: { es: "Kit de marca", en: "Brand kit", order: 1000 },
  profile: { es: "Perfil del negocio", en: "Business profile", order: 1001 },
  context: { es: "Contexto del negocio", en: "Business context", order: 1002 },
  decisions: { es: "Decisiones", en: "Decisions", order: 1003 },
};

/** Where an entry shows: the catalogue's section and task, or a pseudo-section (brand kit, profile, context). */
function place(e: Entry, lang: Lang) {
  const pseudo = (id: keyof typeof PSEUDO, taskName: string, fieldName: string | null) => ({ sectionId: id as string, sectionName: PSEUDO[id][lang], order: PSEUDO[id].order, taskName, fieldName });
  if (e.itemId === DECISIONS_TASK) return pseudo("decisions", PSEUDO.decisions[lang], null);
  if (e.itemId === "context") return pseudo("context", PSEUDO.context[lang], null);
  if (e.itemId === KIT_ITEM) return pseudo("brand", PSEUDO.brand[lang], e.key ? (KIT_SLOTS[e.key]?.es ?? e.key) : null);
  const sections = loadCatalogue();
  const si = sections.findIndex((s) => s.items.some((t) => t.id === e.itemId));
  const task = sections[si]?.items.find((t) => t.id === e.itemId);
  if (!task) return pseudo("profile", e.itemId === "business-profile" ? PSEUDO.profile[lang] : e.itemId, e.key);
  const f = task.fields?.find((x) => x.id === e.key);
  return { sectionId: sections[si]!.id, sectionName: text(sections[si]!.title, lang) ?? sections[si]!.id, order: si, taskName: text(task.title, lang) ?? task.id, fieldName: e.key ? (f ? (text(f.label, lang) ?? e.key) : e.key) : null };
}

export function sectionsOf(entries: Entry[], lang: Lang) {
  const groups = new Map<string, { order: number; sectionId: string; sectionName: string; items: object[] }>();
  for (const e of entries) {
    const p = place(e, lang);
    const show = (v: string | null) => {
      if (e.kind !== "decision" || v === null) return v;
      const d = JSON.parse(v) as { title: string; body: string; status: string };
      return `[${d.status}] ${d.title}${d.body ? `\n${d.body}` : ""}`;
    };
    const g = groups.get(p.sectionId) ?? { order: p.order, sectionId: p.sectionId, sectionName: p.sectionName, items: [] };
    groups.set(p.sectionId, g);
    g.items.push({ taskId: e.itemId, taskName: p.taskName, fieldId: e.key ? `${e.itemId}/${e.key}` : null, fieldName: p.fieldName, kind: e.itemId === KIT_ITEM && e.kind === "value" ? "kit" : e.kind, before: show(e.before), after: show(e.after) });
  }
  return [...groups.values()].sort((a, b) => a.order - b.order).map((g) => ({ sectionId: g.sectionId, sectionName: g.sectionName, items: g.items }));
}

/** Compares a version with another one or with the current state (`to` "current" or omitted). */
export async function diffVersions(tenantId: string, fromId: string, to: string | undefined, lang: Lang) {
  const from = await versionRow(tenantId, fromId);
  const other = to && to !== "current" ? await versionRow(tenantId, to) : null;
  const target = other?.snapshot ?? (await getDb().transaction((tx) => snapshotOf(tx, tenantId)));
  const ref = (v: typeof from) => ({ id: v.id, name: v.name, createdAt: v.createdAt });
  return { from: ref(from), to: other ? ref(other) : null, sections: sectionsOf(diffSnapshots(from.snapshot, target), lang) };
}

/** Changes made in a section of a version diff: a catalogue section (id, name or alias) or brand, profile, context. */
const sectionIdOf = (ref: string) => (ref in PSEUDO ? ref : resolve("section", ref).node.id);

/**
 * Puts the company back as the version had it: first a before_restore version, then every difference as a normal
 * change (so each one can be undone), files included (a soft-deleted file comes back). One transaction.
 */
export async function restoreVersion(tenantId: string, versionId: string, who: { actor: Actor; userId: string; section?: string }) {
  const target = await versionRow(tenantId, versionId);
  const only = who.section ? sectionIdOf(who.section) : undefined;
  const out = await getDb().transaction(async (tx) => {
    await tx.select({ id: tenants.id }).from(tenants).where(eq(tenants.id, tenantId)).for("update");
    const current = await snapshotOf(tx, tenantId);
    const saved = await createVersion(tx, tenantId, "before_restore", `Antes de restaurar «${target.name}»`, who.userId);
    const entries = diffSnapshots(current, target.snapshot).filter((e) => !only || place(e, "es").sectionId === only);
    const log: Map<string, Log[]> = new Map();
    const add = (itemId: string, l: Log) => log.set(itemId, [...(log.get(itemId) ?? []), l]);
    const state = new Map<string, State>(current.progress.map((r) => [r.itemId, { status: r.status, note: r.note, values: { ...r.values } }]));
    let changed = 0;
    for (const e of entries) {
      const gid = e.key ? `${e.itemId}/${e.key}` : null;
      if (e.kind === "context") {
        await writeContext(tx, tenantId, e.after ?? "", who.actor);
        continue;
      }
      if (e.kind === "decision") {
        changed += await restoreDecision(tx, tenantId, who.actor, e.key!, e.before, e.after);
        continue;
      }
      if (e.kind === "file") {
        const set = e.after === null ? { deletedAt: new Date() } : { deletedAt: null };
        const hit = await tx.update(checklistFiles).set(set).where(and(eq(checklistFiles.id, e.fileId!), eq(checklistFiles.tenantId, tenantId))).returning({ id: checklistFiles.id });
        if (hit.length) add(e.itemId, { kind: "file", fieldId: gid, oldValue: e.before, newValue: e.after });
        continue;
      }
      const s = state.get(e.itemId) ?? { ...blank, values: {} };
      state.set(e.itemId, s);
      if (e.kind === "status") s.status = e.after!;
      else if (e.kind === "note") s.note = e.after;
      else if (e.after === null) delete s.values[e.key!];
      else s.values[e.key!] = e.after;
      add(e.itemId, { kind: e.kind, fieldId: gid, oldValue: e.before, newValue: e.after });
    }
    changed += entries.filter((e) => e.kind === "context").length;
    for (const [itemId, rows] of log) {
      const s = state.get(itemId);
      if (s && rows.some((r) => r.kind !== "file")) {
        const set = { status: s.status as "pending" | "done" | "na", note: s.note, values: s.values, updatedBy: who.userId, updatedAt: new Date() };
        await tx.insert(checklistProgress).values({ tenantId, itemId, ...set }).onConflictDoUpdate({ target: [checklistProgress.tenantId, checklistProgress.itemId], set });
      }
      await record(tx, tenantId, itemId, who.actor, rows);
      changed += rows.length;
    }
    return { changed, saved };
  });
  await announceVersion(tenantId, out.saved);
  return { changed: out.changed };
}

// ---------- scheduled jobs ----------
/** Deletes the changes and versions past each company's window, then the soft-deleted files no kept version references. */
export async function purgeHistory(now = Date.now()) {
  const db = getDb();
  let rows = 0;
  for (const { id } of await db.select({ id: tenants.id }).from(tenants)) {
    const cutoff = await historyCutoff(id, now);
    if (!cutoff) continue;
    rows += (await db.delete(changes).where(and(eq(changes.tenantId, id), lt(changes.at, cutoff))).returning({ id: changes.id })).length;
    rows += (await db.delete(versions).where(and(eq(versions.tenantId, id), lt(versions.createdAt, cutoff))).returning({ id: versions.id })).length;
  }
  let files = 0;
  for (const f of await db.select().from(checklistFiles).where(isNotNull(checklistFiles.deletedAt))) {
    const [ref] = await db
      .select({ id: versions.id })
      .from(versions)
      .where(and(eq(versions.tenantId, f.tenantId), sql`${versions.snapshot}->'files' @> ${JSON.stringify([{ id: f.id }])}::jsonb`))
      .limit(1);
    if (ref) continue;
    await eraseChecklistFile(f);
    files++;
  }
  return { rows, files };
}

/** On the 1st: a monthly version for each active company that changed since its last version. */
export async function monthlyVersions(now = new Date()) {
  const { rows } = await getDb().execute<{ id: string }>(sql`
    select t.id from dsm_tenants t where not t.paused and exists (
      select 1 from dsm_changes c where c.tenant_id = t.id
        and c.at >= coalesce((select max(v.created_at) from dsm_versions v where v.tenant_id = t.id), 'epoch'::timestamptz))`);
  for (const { id } of rows) {
    const v = await getDb().transaction((tx) => createVersion(tx, id, "monthly", AUTO_NAME.monthly(now), null));
    await announceVersion(id, v);
  }
  return rows.length;
}
