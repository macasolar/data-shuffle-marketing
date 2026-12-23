// Public links for images that are meant to be public (logos, covers, photos...). Only a brand kit slot or a catalogue
// file field marked `public: true` is ever served without login; everything else stays behind the session.
// URLs (company segment = dsm_tenants.public_id, never the internal id):
//   latest:    /f/<publicId>/<item>/<field>/<name>          newest file of a single-file target, cache 5 min
//   versioned: /f/<publicId>/<item>/<field>/<fileId>/<name> that exact file, immutable
// A target with several files (multiple: true) has no latest URL (which one would it be?): versioned only.
import { and, desc, eq, isNull } from "drizzle-orm";
import { loadCatalogue } from "../api/catalogue.js";
import { KIT_ITEM, KIT_SLOTS } from "../api/kit-slots.js";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { checklistFiles, tenants } from "../db/schema.js";

/** The target's public rule, or undefined when it is private (the default). */
export function publicTarget(itemId: string, fieldId: string): { multiple: boolean } | undefined {
  const f = itemId === KIT_ITEM ? KIT_SLOTS[fieldId] : loadCatalogue().flatMap((s) => s.items).find((t) => t.id === itemId)?.fields?.find((x) => x.id === fieldId);
  return f?.public ? { multiple: Boolean(f.multiple) } : undefined;
}

const origin = () => (config.PUBLIC_URL ?? "").replace(/\/+$/, "");
const seg = (name: string) => encodeURIComponent(name);

async function publicIdOf(tenantId: string) {
  const [t] = await getDb().select({ publicId: tenants.publicId }).from(tenants).where(eq(tenants.id, tenantId));
  return t?.publicId ?? "";
}

/** Adds publicUrl and latestUrl to files of one company; the company's public id is read only when some target is public. */
export async function withUrls<F extends { id: string; name: string; itemId: string; fieldId: string }>(tenantId: string, files: F[]) {
  const pub = files.some((f) => publicTarget(f.itemId, f.fieldId)) ? await publicIdOf(tenantId) : "";
  return files.map((f) => ({ ...f, ...fileUrls(pub, f) }));
}

/** `publicUrl` (versioned) and `latestUrl` of a file, both null when its target is not public. PUBLIC_URL makes them absolute. */
export function fileUrls(publicId: string, f: { id: string; name: string; itemId: string; fieldId: string }) {
  const rule = publicTarget(f.itemId, f.fieldId);
  if (!rule) return { publicUrl: null, latestUrl: null };
  const base = `${origin()}/f/${publicId}/${f.itemId}/${f.fieldId}`;
  return { publicUrl: `${base}/${f.id}/${seg(f.name)}`, latestUrl: rule.multiple ? null : `${base}/${seg(f.name)}` };
}

/** Finds what a public request asks for: null for anything not public, deleted or of a paused company. */
export async function findPublicFile(publicId: string, itemId: string, fieldId: string, fileId?: string) {
  if (!publicTarget(itemId, fieldId)) return null;
  const [row] = await getDb()
    .select({ path: checklistFiles.path, mime: checklistFiles.mime, name: checklistFiles.name })
    .from(checklistFiles)
    .innerJoin(tenants, eq(tenants.id, checklistFiles.tenantId))
    .where(and(eq(tenants.publicId, publicId), eq(tenants.paused, false), eq(checklistFiles.itemId, itemId), eq(checklistFiles.fieldId, fieldId), isNull(checklistFiles.deletedAt), ...(fileId ? [eq(checklistFiles.id, fileId)] : [])))
    .orderBy(desc(checklistFiles.createdAt))
    .limit(1);
  return row ?? null;
}
