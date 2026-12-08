import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

// AES-256-GCM for values stored at rest (Metricool tokens, client secrets, PKCE verifiers).
// Format: v1.<iv>.<tag>.<ciphertext>, base64url. A fresh 12-byte IV per value; the auth tag is checked on decrypt.
export type TokenCipher = { encrypt(plain: string): string; decrypt(sealed: string): string };

/** TOKEN_KEY is `openssl rand -base64 32`: exactly 32 bytes once decoded. */
export function createTokenCipher(keyBase64: string): TokenCipher {
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== 32) throw new Error("TOKEN_KEY must be 32 bytes, base64 encoded");
  return {
    encrypt(plain) {
      const iv = randomBytes(12);
      const c = createCipheriv("aes-256-gcm", key, iv);
      const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
      return ["v1", iv, c.getAuthTag(), ct].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
    },
    decrypt(sealed) {
      const [v, iv, tag, ct] = sealed.split(".");
      if (v !== "v1" || !iv || !tag || ct === undefined) throw new Error("not an encrypted value");
      const d = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
      const t = Buffer.from(tag, "base64url");
      if (t.length !== 16) throw new Error("bad auth tag"); // a truncated tag would weaken the check
      d.setAuthTag(t);
      // final() throws when the tag does not match: tampered value or wrong key.
      return Buffer.concat([d.update(Buffer.from(ct, "base64url")), d.final()]).toString("utf8");
    },
  };
}
