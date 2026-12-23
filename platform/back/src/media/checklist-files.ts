// Storing and removing the files of a checklist field (the portal and the public API share this).
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { config } from "../config.js";
import { getDb } from "../db/client.js";
import { checklistFiles } from "../db/schema.js";
import { extractText, readable } from "./extract.js";
import { safeObjectName } from "./gcs.js";
import { svgProblem } from "./svg.js";
import { AppError } from "../errors.js";

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
// Brand files, photos, short videos and documents. Anything else is refused.
const MEDIA_TYPE = /^(image\/(png|jpeg|gif|webp|svg\+xml|avif|x-icon|vnd\.microsoft\.icon)|video\/(mp4|quicktime|webm)|application\/(pdf|postscript|illustrator))$/;
export const allowedMime = (mime: string) => MEDIA_TYPE.test(mime) || readable(mime);

export const fileColumns = {
  id: checklistFiles.id,
  itemId: checklistFiles.itemId,
  fieldId: checklistFiles.fieldId,
  name: checklistFiles.name,
  mime: checklistFiles.mime,
  size: checklistFiles.size,
  createdAt: checklistFiles.createdAt,
  /** Characters of text read from a document; null when not read. The text itself stays server-side. */
  chars: sql<number | null>`char_length(${checklistFiles.text})`,
};

/** Writes the bytes under UPLOADS_DIR and the row; no row, no orphan file. `warn` reports a document that could not be read. */
export async function saveChecklistFile(f: { tenantId: string; itemId: string; fieldId: string; name: string; mime: string; body: Buffer; userId: string }, warn: (e: unknown, name: string) => void = () => {}) {
  // <tenant>/<item>/<field>/<file id>-<safe name>: every part is validated by the caller, so the path stays inside UPLOADS_DIR.
  const id = randomUUID();
  const path = [f.tenantId, f.itemId, f.fieldId, `${id}-${safeObjectName(f.name)}`].join("/");
  const abs = join(config.UPLOADS_DIR, path);
  await mkdir(dirname(abs), { recursive: true });
  // A document that cannot be read is still stored; it just brings no text.
  const text = readable(f.mime) ? await extractText(f.mime, f.body).catch((e) => (warn(e, f.name), null)) : null;
  await writeFile(abs, f.body, { flag: "wx" });
  try {
    const [row] = await getDb()
      .insert(checklistFiles)
      .values({ id, tenantId: f.tenantId, itemId: f.itemId, fieldId: f.fieldId, name: f.name, path, mime: f.mime, size: f.body.length, text, uploadedBy: f.userId })
      .returning(fileColumns);
    return row!;
  } catch (e) {
    await rm(abs, { force: true });
    throw e;
  }
}

/** Soft delete: a version inside its retention may still reference the file. The daily purge erases it (see history.ts). */
export async function removeChecklistFile(row: { id: string; tenantId: string }) {
  await getDb().update(checklistFiles).set({ deletedAt: new Date() }).where(and(eq(checklistFiles.id, row.id), eq(checklistFiles.tenantId, row.tenantId)));
}

/** Deletes the row, then the bytes. */
export async function eraseChecklistFile(row: { id: string; tenantId: string; path: string }) {
  await getDb().delete(checklistFiles).where(and(eq(checklistFiles.id, row.id), eq(checklistFiles.tenantId, row.tenantId)));
  await rm(join(config.UPLOADS_DIR, row.path), { force: true });
}

const SIGNATURES: Record<string, (b: Buffer) => boolean> = {
  "image/png": (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
  "image/gif": (b) => b.subarray(0, 4).toString("latin1") === "GIF8",
  "application/pdf": (b) => b.subarray(0, 1024).includes("%PDF-"),
};

/** SVG upload safety (every way in: portal, API, MCP): a dangerous SVG is rejected, see svg.ts. */
export function assertSafeSvg(mime: string, body: Buffer) {
  if (mime !== "image/svg+xml") return;
  const why = svgProblem(body);
  if (why === "not_svg") throw new AppError(400, "mime_mismatch", "The content is not an SVG image.");
  if (why) throw new AppError(400, "unsafe_svg", `The SVG is not accepted: ${why}. Export a plain SVG without scripts, event handlers, foreignObject or external references.`);
}

/** The bytes must be what the type says (PNG, JPEG, WebP, GIF, PDF by signature, SVG by its text). API and MCP uploads. */
export function assertContent(mime: string, body: Buffer) {
  assertSafeSvg(mime, body);
  if (SIGNATURES[mime] && !SIGNATURES[mime](body)) throw new AppError(400, "mime_mismatch", `The content is not a valid ${mime} file; the declared type does not match the bytes.`);
}

const BY_EXT: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", avif: "image/avif", ico: "image/x-icon", mp4: "video/mp4", mov: "video/quicktime", webm: "video/webm", pdf: "application/pdf", ai: "application/illustrator", eps: "application/postscript", txt: "text/plain", md: "text/markdown", csv: "text/csv", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation", odt: "application/vnd.oasis.opendocument.text", odp: "application/vnd.oasis.opendocument.presentation" };
/** The type a file name suggests, or "" when unknown. */
export const mimeFromName = (name: string) => BY_EXT[name.split(".").pop()?.toLowerCase() ?? ""] ?? "";

/** Does a file match an `accept` list like "image/png,image/svg+xml,.ico" (as the portal's file input reads it)? */
export const matchesAccept = (accept: string, mime: string, name: string) =>
  accept.split(",").some((t) => {
    const a = t.trim().toLowerCase();
    return a.startsWith(".") ? name.toLowerCase().endsWith(a) : a.endsWith("/*") ? mime.startsWith(a.slice(0, -1)) : a === mime;
  });
