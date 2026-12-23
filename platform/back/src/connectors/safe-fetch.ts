// Fetching a page someone else named (the presence audit) without letting it reach inside our network.
// Every address is checked when the socket connects, so a DNS answer that changes between the check
// and the connection (rebinding) is caught too. What comes back is untrusted text, never instructions.
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(net, prefix, "ipv4");
}
for (const [net, prefix] of [
  ["::", 128],
  ["::1", 128],
  ["64:ff9b::", 96],
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blocked.addSubnet(net, prefix, "ipv6");
}

/** True for an address on the public internet. IPv4-mapped IPv6 is judged by its IPv4 part. */
export function isPublicAddress(address: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped) return isPublicAddress(mapped[1]!);
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return !blocked.check(address, "ipv6");
  return false;
}

export class UnsafeUrlError extends Error {}

/** Parses a user-given site ("example.com" or a URL) and refuses what must never be fetched. */
export function parseTargetUrl(raw: string): URL {
  const s = raw.trim();
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    throw new UnsafeUrlError(`no es una dirección web: "${raw}"`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new UnsafeUrlError(`protocolo no permitido: ${url.protocol}`);
  if (url.username || url.password) throw new UnsafeUrlError("la dirección no puede llevar usuario ni contraseña");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || /\.(localhost|local|internal|home\.arpa)$/.test(host) || !host.includes(".") && !isIP(host)) {
    throw new UnsafeUrlError(`dirección interna: ${host}`);
  }
  if (isIP(host) && !isPublicAddress(host)) throw new UnsafeUrlError(`dirección interna: ${host}`);
  return url;
}

// Resolves, then refuses unless every address is public. Used by the socket itself (and by the audit's TLS probe).
export const safeLookup: LookupFunction = (hostname, options, callback) => {
  dnsLookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const list = addresses as LookupAddress[];
    const bad = list.find((a) => !isPublicAddress(a.address));
    if (!list.length || bad) return callback(new UnsafeUrlError(`${hostname} apunta a una dirección interna`), "", 0);
    if (options.all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, list);
    callback(null, list[0]!.address, list[0]!.family);
  });
};

export type FetchedPage = { url: string; status: number; contentType: string; text: string; truncated: boolean };

/** raw: return the body as received (HTML kept), for parsers that need the tags. */
/** timeoutMs: idle time per socket. deadlineMs: total time for the whole fetch, redirects included. */
export type SafeFetchOptions = { timeoutMs?: number; deadlineMs?: number; maxBytes?: number; maxRedirects?: number; raw?: boolean };

/** Destroys `req` when the total deadline passes (a server dripping a byte at a time never hits the idle timeout). */
export function armDeadline(req: { destroy(e: Error): unknown }, ms: number, onFire: (e: Error) => void): () => void {
  const timer = setTimeout(() => {
    const e = new Error(`deadline of ${ms} ms passed`);
    onFire(e);
    req.destroy(e);
  }, Math.max(0, ms));
  return () => clearTimeout(timer);
}

/** One GET, no redirects followed. `safe: false` (development loopback only) skips the address guard. */
export function getOnce(url: URL, timeoutMs: number, maxBytes: number, deadlineMs: number, safe = true) {
  return new Promise<{ status: number; location?: string; contentType: string; body: Buffer; truncated: boolean }>((resolve, reject) => {
    const mod = url.protocol === "https:" ? https : http;
    let killed: Error | null = null;
    const req = mod.get(url, { ...(safe ? { lookup: safeLookup } : {}), timeout: timeoutMs, headers: { "user-agent": "dsm-presence-audit", accept: "text/html,*/*;q=0.5" } }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      let truncated = false;
      res.on("data", (c: Buffer) => {
        if (size >= maxBytes) {
          truncated = true;
          res.destroy();
          return;
        }
        chunks.push(c.subarray(0, maxBytes - size));
        size += c.length;
      });
      const done = () => {
        disarm();
        // A destroyed request also closes the response: that is a failure, never a short page.
        if (killed) return reject(killed);
        resolve({
          status: res.statusCode ?? 0,
          location: res.headers.location,
          contentType: String(res.headers["content-type"] ?? ""),
          body: Buffer.concat(chunks),
          truncated: truncated || size > maxBytes,
        });
      };
      res.on("end", done);
      res.on("close", done);
      res.on("error", reject);
    });
    const disarm = armDeadline(req, deadlineMs, (e) => (killed = e));
    req.on("timeout", () => req.destroy((killed = new Error(`timeout after ${timeoutMs} ms`))));
    req.on("error", (e) => (disarm(), reject(e)));
  });
}

/** Strips a page to readable text: no scripts, styles or tags. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|noscript|template)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

/** GET with redirects re-checked hop by hop, an idle timeout per hop, a total deadline, and a size cap. */
export async function safeFetchText(raw: string, opts: SafeFetchOptions = {}): Promise<FetchedPage> {
  const { timeoutMs = 10_000, deadlineMs = 30_000, maxBytes = 2_000_000, maxRedirects = 3, raw: keepHtml = false } = opts;
  const end = Date.now() + deadlineMs;
  let url = parseTargetUrl(raw);
  for (let hop = 0; ; hop++) {
    const left = end - Date.now();
    if (left <= 0) throw new Error(`deadline of ${deadlineMs} ms passed`);
    const res = await getOnce(url, timeoutMs, maxBytes, left);
    if (res.status >= 300 && res.status < 400 && res.location) {
      if (hop >= maxRedirects) throw new UnsafeUrlError("demasiadas redirecciones");
      url = parseTargetUrl(new URL(res.location, url).toString());
      continue;
    }
    const body = res.body.toString("utf8");
    return {
      url: url.toString(),
      status: res.status,
      contentType: res.contentType,
      text: !keepHtml && /html/i.test(res.contentType) ? htmlToText(body) : body,
      truncated: res.truncated,
    };
  }
}
