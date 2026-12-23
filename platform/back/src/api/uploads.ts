// Two ways to put a file in without sending its bytes through a tool call: a single-use PUT link (create_upload_url)
// and a download by the server (upload_from_url). Both end in the same putFile as upload_file.
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { apiKeys, uploadTokens, users } from "../db/schema.js";
import { config } from "../config.js";
import { getOnce } from "../connectors/safe-fetch.js";
import { allowedMime, MAX_FILE_BYTES, mimeFromName } from "../media/checklist-files.js";
import { checkWebhookUrl } from "../webhooks/webhooks.js";
import { placeOf, putFile, targetOf } from "./content.js";
import { type KeyCtx } from "./service.js";
import { assertWrite, fail } from "./write.js";

export const UPLOAD_URL_MINUTES = 15;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const origin = () => (config.PUBLIC_URL ?? "").replace(/\/+$/, "");

/** A single-use link to PUT the raw bytes of one file to `target`. */
export async function createUploadUrl(k: KeyCtx, companyId: string, target: string, filename: string, mime?: string) {
  assertWrite(k);
  const at = await placeOf(k, companyId, target); // also proves the company and the target exist
  const name = filename.trim().slice(0, 200);
  if (!name) throw fail("bad_request", "The file needs a name.");
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + UPLOAD_URL_MINUTES * 60_000);
  await getDb().insert(uploadTokens).values({ tokenHash: sha(token), tenantId: companyId, target: targetOf(at.itemId, at.fieldId), filename: name, mime: mime?.trim() || null, apiKeyId: k.id, expiresAt });
  return { uploadUrl: `${origin()}/api/uploads/${token}`, expiresAt, method: "PUT" as const, maxBytes: MAX_FILE_BYTES, target: targetOf(at.itemId, at.fieldId) };
}

/** The PUT: the token is the only credential. It acts as the key or connection that made the link. */
export async function redeemUpload(token: string, body: Buffer, headerMime: string) {
  const db = getDb();
  const [row] = await db.select().from(uploadTokens).where(eq(uploadTokens.tokenHash, sha(token)));
  if (!row) throw fail("not_found", "Upload link not found.", 404);
  if (row.usedAt) throw fail("upload_url_used", "This upload link was already used. Ask for a new one with create_upload_url.", 410);
  if (row.expiresAt <= new Date()) throw fail("upload_url_expired", "This upload link expired. Ask for a new one with create_upload_url.", 410);
  const [who] = await db.select({ key: apiKeys, role: users.role }).from(apiKeys).innerJoin(users, eq(users.id, apiKeys.userId)).where(eq(apiKeys.id, row.apiKeyId));
  // An OAuth access row is replaced when the token refreshes, so only a company key's revocation cancels a link.
  if (!who || (who.key.tenantId && who.key.revokedAt)) throw fail("upload_url_expired", "The key that made this link was revoked.", 410);
  // Claimed before the work so two PUTs cannot both pass; given back if the file is refused.
  const claimed = await db.update(uploadTokens).set({ usedAt: new Date() }).where(and(eq(uploadTokens.id, row.id), isNull(uploadTokens.usedAt))).returning({ id: uploadTokens.id });
  if (!claimed.length) throw fail("upload_url_used", "This upload link was already used. Ask for a new one with create_upload_url.", 410);
  // ent is not read by putFile; the write scope was checked when the link was made.
  const k = { id: who.key.id, userId: who.key.userId, isAdmin: who.role === "platform_admin", tenantId: who.key.tenantId, scopes: ["write"], name: who.key.name, ent: undefined as never } satisfies KeyCtx;
  try {
    const at = await placeOf(k, row.tenantId, row.target);
    const mime = row.mime || mimeFromName(row.filename) || headerMime;
    const out = await putFile(k, row.tenantId, at, { name: row.filename, mime, body });
    return { ...out, target: targetOf(at.itemId, at.fieldId) };
  } catch (e) {
    await db.update(uploadTokens).set({ usedAt: null }).where(eq(uploadTokens.id, row.id));
    throw e;
  }
}

const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 10_000;
const isLoopbackHttp = (raw: string) => process.env.NODE_ENV !== "production" && /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])([:/]|$)/i.test(raw.trim());

/** The server downloads `url` (https only, public addresses only, 3 redirects, 10 s, size cap) and stores it like upload_file. */
export async function uploadFromUrl(k: KeyCtx, companyId: string, target: string, rawUrl: string, filename?: string) {
  assertWrite(k);
  const at = await placeOf(k, companyId, target);
  const end = Date.now() + TIMEOUT_MS;
  let raw = rawUrl;
  for (let hop = 0; ; hop++) {
    const loop = isLoopbackHttp(raw);
    const check = checkWebhookUrl(raw, !loop);
    if (!check.ok) throw fail("unsafe_url", "The URL must be https and point to a public address (no localhost, private networks or credentials in the URL).");
    const left = end - Date.now();
    if (left <= 0) throw fail("download_failed", "The download took longer than 10 seconds.", 504);
    const res = await getOnce(check.url, TIMEOUT_MS, MAX_FILE_BYTES, left, !loop).catch((e: Error) => {
      throw fail("download_failed", `Could not download the file: ${e.message}`, 502);
    });
    if (res.status >= 300 && res.status < 400 && res.location) {
      if (hop >= MAX_REDIRECTS) throw fail("download_failed", "Too many redirects (maximum 3).", 502);
      raw = new URL(res.location, check.url).toString();
      continue;
    }
    if (res.status < 200 || res.status >= 300) throw fail("download_failed", `The URL answered ${res.status}.`, 502);
    if (res.truncated) throw fail("too_large", `The file is too large (maximum ${MAX_FILE_BYTES / 1024 / 1024} MB).`, 413);
    const name = filename?.trim() || decodeURIComponent(check.url.pathname.split("/").pop() ?? "").trim() || "file";
    const header = res.contentType.split(";")[0]!.trim().toLowerCase();
    const mime = header && header !== "application/octet-stream" && allowedMime(header) ? header : mimeFromName(name) || header;
    const done = await putFile(k, companyId, at, { name, mime, body: res.body });
    return { ...done, target: targetOf(at.itemId, at.fieldId) };
  }
}
