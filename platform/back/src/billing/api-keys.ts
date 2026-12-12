// API keys: "dsk_live_" + 24 random bytes. Only the sha256 is stored; the prefix is shown in lists.
import { createHash, randomBytes } from "node:crypto";

export const hashKey = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** A new key: show `secret` once, store `prefix` and `hash`. */
export function newApiKey(): { secret: string; prefix: string; hash: string } {
  const secret = `dsk_live_${randomBytes(24).toString("base64url")}`;
  return { secret, prefix: secret.slice(0, 12), hash: hashKey(secret) };
}
