import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number, opts: ScryptOptions) => Promise<Buffer>;

// N=2^15, r=8, p=1: 32 MiB per hash, above Node's default N=2^14. maxmem leaves room (Node's default is exactly 32 MiB).
const PARAMS = { N: 2 ** 15, r: 8, p: 1 };
const MAXMEM = 64 * 1024 * 1024;
// Hashes made before the parameters were stored: "salt:hash", at Node's defaults.
const LEGACY = { N: 2 ** 14, r: 8, p: 1 };

/** "scrypt:N:r:p:salt:hash", so the parameters can rise later without breaking stored hashes. */
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64, { ...PARAMS, maxmem: MAXMEM });
  return `scrypt:${PARAMS.N}:${PARAMS.r}:${PARAMS.p}:${salt.toString("hex")}:${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string) {
  const parts = stored.split(":");
  let params = LEGACY;
  let salt: string | undefined;
  let hash: string | undefined;
  if (parts.length === 2) [salt, hash] = parts;
  else if (parts.length === 6 && parts[0] === "scrypt") {
    const [N, r, p] = parts.slice(1, 4).map(Number) as [number, number, number];
    if (![N, r, p].every(Number.isInteger) || N > 2 ** 17 || r > 8 || p > 4) return false;
    params = { N, r, p };
    [salt, hash] = parts.slice(4);
  }
  if (!salt || !hash) return false;
  const actual = await scrypt(password, Buffer.from(salt, "hex"), 64, { ...params, maxmem: MAXMEM * 4 });
  const expected = Buffer.from(hash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
