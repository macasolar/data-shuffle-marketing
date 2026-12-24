// More writes of the public API: files of a field, the brand kit, the business profile and the business context.
// Each change is a dsm_changes row (the portal lists it; undo works for values, not for files or the context).
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { DEFAULT_MAX_LENGTH, loadCatalogue, resolve, splitLang } from "./catalogue.js";
import { KIT_ITEM, KIT_SLOTS, targetOf } from "./kit-slots.js";
import { companyOfKey, filesOf, getProfile, type KeyCtx } from "./service.js";
import { writeContext } from "./history.js";
import { PROFILE_KEYS } from "./profile-rules.js";
import { actorOf, announce, assertWrite, checkLang, fail, fieldsOf, findField, globalId, type Log } from "./write.js";
import { getDb } from "../db/client.js";
import { changes, checklistFiles, checklistProgress, tenants } from "../db/schema.js";
import { allowedMime, assertContent, matchesAccept, MAX_FILE_BYTES, removeChecklistFile, saveChecklistFile } from "../media/checklist-files.js";
import { withUrls } from "../media/public-files.js";
import { CONTEXT_KEY, MAX_CONTEXT } from "../routes/checklist.routes.js";
import { createCompany } from "../routes/companies.routes.js";

export const PROFILE_ITEM = "business-profile";
const LONG = DEFAULT_MAX_LENGTH;
const SHORT = 500;

// ---------- files ----------
export type Upload = { name: string; mime: string; body: Buffer };
type Place = { itemId: string; fieldId: string; global: string; multiple: boolean; accept?: string; task: { id: string; name: string } };

async function fileField(k: KeyCtx, companyId: string, taskRef: string, fieldRef: string): Promise<Place> {
  await companyOfKey(k, companyId);
  const task = resolve("task", taskRef).node;
  const hit = findField(task, fieldRef);
  if (!hit) throw fail("unknown_field", `Unknown field "${fieldRef}" in task ${task.id}. Valid fields: ${fieldsOf(task).map((f) => `${globalId(task, f)} (${f.name})`).join(", ") || "none"}.`);
  if (hit.node.kit?.length) throw fail("kit_field", `Field ${globalId(task, hit.node)} is part of the brand kit. Upload to one of its kit slots (${hit.node.kit.join(", ")}): POST /v1/companies/{id}/brand-kit/files/{slot}, or upload_file with target "kit:<slot>".`);
  if (hit.node.type !== "file") throw fail("not_a_file_field", `Field ${globalId(task, hit.node)} holds text, not files. Set it with PUT /v1/companies/{id}/fields/{field}.`);
  return { itemId: task.id, fieldId: hit.node.id, global: globalId(task, hit.node), multiple: Boolean(hit.node.multiple), task };
}

async function kitSlot(k: KeyCtx, companyId: string, slot: string): Promise<Place> {
  await companyOfKey(k, companyId);
  const s = KIT_SLOTS[slot];
  if (!s) throw fail("unknown_slot", `Unknown brand kit slot "${slot}". File slots: ${KIT_FILE_SLOTS.join(", ")}.`);
  if (s.kind !== "file") throw fail("not_a_file_slot", `Slot "${slot}" holds text. Set it with PATCH /v1/companies/{id}/brand-kit or set_brand_kit. File slots: ${KIT_FILE_SLOTS.join(", ")}.`);
  return { itemId: KIT_ITEM, fieldId: slot, global: `${KIT_ITEM}/${slot}`, multiple: Boolean(s.multiple), accept: s.accept, task: { id: KIT_ITEM, name: KIT_ITEM } };
}
const KIT_FILE_SLOTS = Object.entries(KIT_SLOTS).filter(([, s]) => s.kind === "file").map(([id]) => id);

const logFile = async (k: KeyCtx, tenantId: string, taskId: string, fieldId: string, oldValue: string | null, newValue: string | null) => {
  const actor = await actorOf(k);
  const row: Log = { kind: "file", fieldId, oldValue, newValue };
  await getDb().insert(changes).values({ ...row, tenantId, taskId, actorType: actor.type, actorId: actor.id, actorLabel: actor.label });
  return [row];
};

/** The one upload path (task fields and kit slots, REST and MCP): type, content, size, slot rules, store, history, webhook. A single-file place that already has its file answers 409 (as the portal hides the drop zone): delete it first. */
export async function putFile(k: KeyCtx, companyId: string, at: Place, up: Upload) {
  const mime = up.mime.split(";")[0]!.trim().toLowerCase();
  if (!allowedMime(mime)) throw fail("unsupported_type", `File type ${mime || "unknown"} is not allowed. Use images, short videos, PDFs or readable documents.`, 415);
  if (!up.body.length) throw fail("empty_file", "The file is empty.");
  if (up.body.length > MAX_FILE_BYTES) throw fail("too_large", `The file is too large (maximum ${MAX_FILE_BYTES / 1024 / 1024} MB).`, 413);
  const name = up.name.trim().slice(0, 200);
  if (!name) throw fail("bad_request", "The file needs a name.");
  if (at.accept && !matchesAccept(at.accept, mime, name)) throw fail("wrong_type_for_slot", `${targetOf(at.itemId, at.fieldId)} accepts only ${at.accept}; this file is ${mime}.`, 415);
  assertContent(mime, up.body);
  const [have] = await getDb().select({ id: checklistFiles.id, name: checklistFiles.name }).from(checklistFiles).where(and(eq(checklistFiles.tenantId, companyId), eq(checklistFiles.itemId, at.itemId), eq(checklistFiles.fieldId, at.fieldId), isNull(checklistFiles.deletedAt))).limit(1);
  if (have && !at.multiple) throw fail("file_exists", `${targetOf(at.itemId, at.fieldId)} holds one file and already has it: ${have.name} (file id ${have.id}). Call delete_file with that id (DELETE the file over REST) and upload again.`, 409);
  const row = await saveChecklistFile({ tenantId: companyId, itemId: at.itemId, fieldId: at.fieldId, name, mime, body: up.body, userId: k.userId });
  await announce(companyId, at.task, "api", await logFile(k, companyId, at.itemId, at.global, null, name));
  const [urls] = await withUrls(companyId, [{ id: row.id, name: row.name, itemId: at.itemId, fieldId: at.fieldId }]);
  return { id: row.id, target: targetOf(at.itemId, at.fieldId), name: row.name, mime: row.mime, size: row.size, createdAt: row.createdAt, publicUrl: urls!.publicUrl, latestUrl: urls!.latestUrl };
}

/** Adds a file to a file field of a task. */
export async function uploadFile(k: KeyCtx, companyId: string, taskRef: string, fieldRef: string, up: Upload) {
  assertWrite(k);
  return putFile(k, companyId, await fileField(k, companyId, taskRef, fieldRef), up);
}

/** Adds a file to a file slot of the brand kit. */
export async function uploadKitFile(k: KeyCtx, companyId: string, slot: string, up: Upload) {
  assertWrite(k);
  return putFile(k, companyId, await kitSlot(k, companyId, slot), up);
}

/** The target as MCP names it: `kit:<slot>`, or a task field by `task/field` id, name or alias. */
export async function placeOf(k: KeyCtx, companyId: string, target: string): Promise<Place> {
  const t = target.trim();
  if (t.startsWith("kit:")) return kitSlot(k, companyId, t.slice(4).trim());
  const f = resolve("field", t).node;
  return fileField(k, companyId, f.taskId, f.fieldId);
}
export { targetOf };

/** Upload by target (MCP). The answer names the target the canonical way. */
export async function uploadTo(k: KeyCtx, companyId: string, target: string, up: Upload) {
  assertWrite(k);
  const at = await placeOf(k, companyId, target);
  const out = await putFile(k, companyId, at, up);
  return { id: out.id, target: targetOf(at.itemId, at.fieldId), name: out.name, mime: out.mime, size: out.size, createdAt: out.createdAt, publicUrl: out.publicUrl, latestUrl: out.latestUrl };
}

/** The company's files, newest last, of one target or all of them. */
export async function listFiles(k: KeyCtx, companyId: string, target?: string) {
  await companyOfKey(k, companyId);
  const at = target ? await placeOf(k, companyId, target) : undefined;
  const rows = await getDb()
    .select({ id: checklistFiles.id, itemId: checklistFiles.itemId, fieldId: checklistFiles.fieldId, name: checklistFiles.name, mime: checklistFiles.mime, size: checklistFiles.size, createdAt: checklistFiles.createdAt })
    .from(checklistFiles)
    .where(and(eq(checklistFiles.tenantId, companyId), isNull(checklistFiles.deletedAt), ...(at ? [eq(checklistFiles.itemId, at.itemId), eq(checklistFiles.fieldId, at.fieldId)] : [])))
    .orderBy(asc(checklistFiles.createdAt));
  return (await withUrls(companyId, rows)).map(({ itemId, fieldId, ...f }) => ({ ...f, target: targetOf(itemId, fieldId) }));
}

/** Soft delete (history, webhook). `where` limits the row to a task field or the kit; without it any file of the company. */
export async function deleteFile(k: KeyCtx, companyId: string, fileId: string, where?: { itemId: string; fieldId?: string }) {
  assertWrite(k);
  await companyOfKey(k, companyId);
  return removeFile(k, companyId, fileId, where);
}

async function removeFile(k: KeyCtx, companyId: string, fileId: string, where?: { itemId: string; fieldId?: string }) {
  const [row] = await getDb()
    .select()
    .from(checklistFiles)
    .where(and(eq(checklistFiles.id, fileId), eq(checklistFiles.tenantId, companyId), isNull(checklistFiles.deletedAt), ...(where ? [eq(checklistFiles.itemId, where.itemId)] : []), ...(where?.fieldId ? [eq(checklistFiles.fieldId, where.fieldId)] : [])));
  if (!row) throw fail("not_found", "File not found.", 404);
  await removeChecklistFile(row);
  const task = row.itemId === KIT_ITEM ? { id: KIT_ITEM, name: KIT_ITEM } : (loadCatalogue().flatMap((s) => s.items).find((t) => t.id === row.itemId) ?? { id: row.itemId, name: row.itemId });
  await announce(companyId, task, "api", await logFile(k, companyId, row.itemId, `${row.itemId}/${row.fieldId}`, row.name, null));
}

/** REST delete inside a task field: the file must belong to that field. */
export async function deleteFieldFile(k: KeyCtx, companyId: string, taskRef: string, fieldRef: string, fileId: string) {
  assertWrite(k);
  const at = await fileField(k, companyId, taskRef, fieldRef);
  return removeFile(k, companyId, fileId, { itemId: at.itemId, fieldId: at.fieldId });
}

// ---------- values of a reserved task (brand kit, profile) ----------
/** Merges `entries` (null clears) into the values of `itemId`, one history row per changed key, in one transaction. */
async function patchStored(k: KeyCtx, companyId: string, itemId: string, entries: Record<string, string | null>) {
  assertWrite(k);
  await companyOfKey(k, companyId);
  const actor = await actorOf(k);
  const log = await getDb().transaction(async (tx) => {
    const [row] = await tx.select().from(checklistProgress).where(and(eq(checklistProgress.tenantId, companyId), eq(checklistProgress.itemId, itemId))).for("update");
    const values = { ...(row?.values ?? {}) };
    const out: Log[] = [];
    for (const [key, v] of Object.entries(entries)) {
      const val = v?.trim() || null;
      const old = values[key] ?? null;
      if (val === old) continue;
      if (val === null) delete values[key];
      else values[key] = val;
      out.push({ kind: "value", fieldId: `${itemId}/${key}`, oldValue: old, newValue: val });
    }
    if (!out.length) return out;
    const set = { values, updatedBy: k.userId, updatedAt: new Date() };
    await tx.insert(checklistProgress).values({ tenantId: companyId, itemId, ...set }).onConflictDoUpdate({ target: [checklistProgress.tenantId, checklistProgress.itemId], set });
    await tx.insert(changes).values(out.map((l) => ({ ...l, tenantId: companyId, taskId: itemId, actorType: actor.type, actorId: actor.id, actorLabel: actor.label })));
    return out;
  });
  await announce(companyId, { id: itemId, name: itemId }, "api", log);
}

const TextValues = z.record(z.string().min(1).max(60), z.string().nullable());
export const KitPatch = z.strictObject({ values: TextValues });
export const ProfilePatch = z.strictObject({ values: TextValues });

const isColors = (v: string) => {
  try {
    const list = JSON.parse(v) as unknown;
    return Array.isArray(list) && list.length <= 30 && list.every((c) => typeof c?.hex === "string" && /^#[0-9a-f]{6}$/i.test(c.hex));
  } catch {
    return false;
  }
};

export async function getBrandKit(k: KeyCtx, companyId: string) {
  await companyOfKey(k, companyId);
  const [row] = await getDb().select({ values: checklistProgress.values }).from(checklistProgress).where(and(eq(checklistProgress.tenantId, companyId), eq(checklistProgress.itemId, KIT_ITEM)));
  const files = await filesOf(companyId, KIT_ITEM);
  const slots = Object.entries(KIT_SLOTS).map(([id, s]) => ({ id, kind: s.kind, label: s.es, multiple: s.multiple ?? false, ...(s.accept && { accept: s.accept }), ...(s.copy && { copy: true }), ...(s.kind === "file" && { files: files.filter((f) => f.target === `kit:${id}`) }) }));
  return { values: row?.values ?? {}, files, slots };
}

/** Text slots only (voice, rules, colours as JSON `[{"name","hex","role"}]`, fonts); the logos and images are files. */
export async function patchBrandKit(k: KeyCtx, companyId: string, body: z.infer<typeof KitPatch>) {
  const langs: { list?: string[] } = {};
  for (const [key, v] of Object.entries(body.values)) {
    const [slot, lang] = splitLang(key);
    const s = KIT_SLOTS[slot];
    if (!s) throw fail("unknown_slot", `Unknown brand kit slot "${slot}". Valid slots: ${Object.keys(KIT_SLOTS).join(", ")}.`);
    if (lang) await checkLang(getDb(), companyId, lang, s.copy, `Slot "${slot}"`, langs);
    if (s.kind === "file") throw fail("not_writable", `Slot "${slot}" holds files and cannot be set here.`);
    const max = s.kind === "long" || s.kind === "colors" ? LONG : SHORT;
    if (v !== null && v.length > max) throw fail("too_long", `Slot "${slot}" is too long (${v.length} characters, maximum ${max}).`);
    if (s.kind === "colors" && v?.trim() && !isColors(v)) throw fail("invalid_colors", `Slot "colors" must be a JSON list like [{"name":"Brand","hex":"#112233","role":"primary"}].`);
  }
  await patchStored(k, companyId, KIT_ITEM, body.values);
  return getBrandKit(k, companyId);
}

// Answers of the business profile wizard (front/src/checklist/profile.ts), and `done` (the portal does not reopen a finished wizard). Other internal keys (plan additions, score baseline, force) are not writable.

export async function patchProfile(k: KeyCtx, companyId: string, body: z.infer<typeof ProfilePatch>) {
  for (const [key, v] of Object.entries(body.values)) {
    if (!PROFILE_KEYS.includes(key)) throw fail("unknown_field", `Unknown profile field "${key}". Valid fields: ${PROFILE_KEYS.join(", ")}.`);
    if (v !== null && v.length > 300) throw fail("too_long", `Profile field "${key}" is too long (maximum 300 characters).`);
    if (v && key !== "site" && !/^[a-z0-9,-]+$/.test(v)) throw fail("invalid_value", `Profile field "${key}" takes an option id like "local" or a comma list of ids, not free text.`);
  }
  await patchStored(k, companyId, PROFILE_ITEM, body.values);
  return getProfile(k, companyId);
}

/** A new company owned by the person behind an OAuth connection; their other tools reach it right away (companies are read live). */
export async function createCompanyFor(k: KeyCtx, name: string) {
  assertWrite(k);
  if (k.tenantId) throw fail("company_key", "Company keys cannot create companies; connect with your account instead.", 403);
  return createCompany({ id: k.userId, role: k.isAdmin ? "platform_admin" : "member" }, name);
}

// ---------- business context ----------
export async function getContext(k: KeyCtx, companyId: string) {
  await companyOfKey(k, companyId);
  const [t] = await getDb().select({ settings: tenants.settings }).from(tenants).where(eq(tenants.id, companyId));
  const c = (t?.settings as Record<string, unknown> | undefined)?.[CONTEXT_KEY];
  return { context: typeof c === "string" ? c : "" };
}

export async function putContext(k: KeyCtx, companyId: string, context: string) {
  assertWrite(k);
  await companyOfKey(k, companyId);
  const next = context.trim();
  if (next.length > MAX_CONTEXT) throw fail("too_long", `The context is too long (${next.length} characters, maximum ${MAX_CONTEXT}).`);
  const old = (await getContext(k, companyId)).context;
  if (old === next) return { context: next };
  const actor = await actorOf(k);
  await getDb().transaction((tx) => writeContext(tx, companyId, next, actor));
  await announce(companyId, { id: "context", name: "context" }, "api", [{ kind: "context", fieldId: null, oldValue: null, newValue: null }]);
  return { context: next };
}
