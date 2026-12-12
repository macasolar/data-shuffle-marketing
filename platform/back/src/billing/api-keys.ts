// API keys: "dsk_live_" + 24 random bytes. Only the sha256 is stored; the prefix is shown in lists.
import { createHash, randomBytes } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { isPlatformAdmin, type AuthUser } from "../auth/guards.js";
import { getDb } from "../db/client.js";
import { memberships, tenants } from "../db/schema.js";
import { forbidden } from "../errors.js";

export const hashKey = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** A new key: show `secret` once, store `prefix` and `hash`. */
export function newApiKey(): { secret: string; prefix: string; hash: string } {
  const secret = `dsk_live_${randomBytes(24).toString("base64url")}`;
  return { secret, prefix: secret.slice(0, 12), hash: hashKey(secret) };
}

/** Each company must be one the caller reaches: a membership, or any company for the platform admin. */
export async function assertCompaniesReachable(auth: AuthUser, ids: string[]) {
  const db = getDb();
  const found = ids.length
    ? await (isPlatformAdmin(auth)
        ? db.select({ id: tenants.id }).from(tenants).where(inArray(tenants.id, ids))
        : db.select({ id: memberships.tenantId }).from(memberships).where(and(eq(memberships.userId, auth.id), inArray(memberships.tenantId, ids))))
    : [];
  if (found.length !== ids.length) throw forbidden();
}
