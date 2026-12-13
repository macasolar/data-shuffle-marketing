// API keys: "dsk_live_" + 24 random bytes. Only the sha256 is stored; the prefix is shown in lists.
import { createHash, randomBytes } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "../db/client.js";
import { apiKeys } from "../db/schema.js";

export const hashKey = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** A new key: show `secret` once, store `prefix` and `hash`. */
export function newApiKey(): { secret: string; prefix: string; hash: string } {
  const secret = `dsk_live_${randomBytes(24).toString("base64url")}`;
  return { secret, prefix: secret.slice(0, 12), hash: hashKey(secret) };
}

/** Revokes a company's keys: those a person created (when they leave it) or all of them (when it is archived). `db` may be a transaction. */
export const revokeCompanyKeys = (db: Pick<ReturnType<typeof getDb>, "update">, tenantId: string, createdByUser?: string) =>
  db
    .update(apiKeys)
    .set({ revokedAt: new Date() })
    .where(and(eq(apiKeys.tenantId, tenantId), isNull(apiKeys.revokedAt), createdByUser ? eq(apiKeys.userId, createdByUser) : undefined));
