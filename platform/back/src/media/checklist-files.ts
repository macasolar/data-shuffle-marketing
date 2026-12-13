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
