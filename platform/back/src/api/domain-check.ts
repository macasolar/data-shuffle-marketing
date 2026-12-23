// "Does this domain look free?" through public RDAP. The IANA bootstrap names each TLD's registry server; a 404 there
// means no such registration. Only buying confirms it, so the answer is never "available".
import { z } from "zod";
import { getOnce } from "../connectors/safe-fetch.js";
import { AppError } from "../errors.js";

export const NOTE = "Only buying the domain confirms it is available. Compare the renewal price (not only the first-year price) and the minimum term before you buy.";
export const DomainCheck = z.object({
  name: z.string(),
  status: z.enum(["looks_free", "registered", "unknown"]).describe("looks_free: the registry has no record. registered. unknown: the check failed"),
  label: z.string().describe('"Looks free", "Registered" or "Couldn\'t check"'),
  registrar: z.string().nullable(),
  expires: z.string().nullable(),
  note: z.string(),
});
export type DomainCheck = z.infer<typeof DomainCheck>;

const LABEL = "(?:xn--)?[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?";
// One label plus TLD, or a country second level like mybusiness.com.pa (the registry lookup uses the last part).
const NAME = new RegExp(`^(${LABEL})\\.(?:(com|net|org|edu|gob|gov|ac|co|sld|nom|abo|ing|med)\\.)?((?:xn--)?[a-z0-9]{1,59})$`);
export const badName = () => new AppError(400, "bad_domain", "Give one domain name like mybusiness.com or mybusiness.com.pa: lowercase, one name and the extension, no www or https://.");

/** The label and the TLD of a valid name; 400 otherwise. */
export function parseDomain(raw: string) {
  const m = raw.length <= 253 ? NAME.exec(raw) : null;
  if (!m || /^[0-9]+$/.test(m[3]!) || (m[2] && !/^[a-z]{2}$/.test(m[3]!)) || m[1]!.slice(2, 4) === "--" && !m[1]!.startsWith("xn--")) throw badName();
  return { label: m[1]!, tld: m[3]! };
}

const BOOTSTRAP = new URL("https://data.iana.org/rdap/dns.json");
const DAY = 86_400_000;
let cache: { at: number; map: Map<string, string> } | undefined;

/** TLD -> https RDAP base of its registry, cached a day. A base that is not https is dropped. */
async function bases(now: number) {
  if (cache && now - cache.at < DAY) return cache.map;
  const res = await getOnce(BOOTSTRAP, 8000, 1_000_000, 8000);
  if (res.status !== 200 || res.truncated) throw new Error(`bootstrap ${res.status}`);
  const doc = JSON.parse(res.body.toString("utf8")) as { services?: [string[], string[]][] };
  const map = new Map<string, string>();
  for (const [tlds, urls] of doc.services ?? []) {
    const https = urls.find((u) => u.startsWith("https://"));
    if (https) for (const t of tlds) map.set(t.toLowerCase(), https.endsWith("/") ? https : `${https}/`);
  }
  cache = { at: now, map };
  return map;
}
export const resetBootstrap = () => (cache = undefined);

type Rdap = { entities?: { roles?: string[]; vcardArray?: [string, [string, unknown, string, unknown][]] }[]; events?: { eventAction?: string; eventDate?: string }[] };
const details = (body: string) => {
  try {
    const d = JSON.parse(body) as Rdap;
    const fn = d.entities?.find((e) => e.roles?.includes("registrar"))?.vcardArray?.[1]?.find((p) => p[0] === "fn")?.[3];
    const expires = d.events?.find((e) => e.eventAction === "expiration")?.eventDate;
    return { registrar: typeof fn === "string" ? fn.slice(0, 200) : null, expires: typeof expires === "string" ? expires.slice(0, 40) : null };
  } catch {
    return { registrar: null, expires: null }; // truncated or odd body: the 200 still says it is registered
  }
};

const LABELS = { looks_free: "Looks free", registered: "Registered", unknown: "Couldn't check" } as const;
const answer = (name: string, status: DomainCheck["status"], more: { registrar?: string | null; expires?: string | null } = {}): DomainCheck => ({ name, status, label: LABELS[status], registrar: more.registrar ?? null, expires: more.expires ?? null, note: NOTE });

export async function checkDomain(raw: string, now = Date.now()): Promise<DomainCheck> {
  const { tld } = parseDomain(raw);
  try {
    const base = (await bases(now)).get(tld);
    if (!base) return answer(raw, "unknown");
    const res = await getOnce(new URL(`${base}domain/${raw}`), 8000, 200_000, 8000);
    if (res.status === 404) return answer(raw, "looks_free");
    if (res.status === 200) return answer(raw, "registered", details(res.body.toString("utf8")));
  } catch {
    // network, timeout, odd bootstrap: "couldn't check", never a guess
  }
  return answer(raw, "unknown");
}

// 30 checks a minute per person or key (in memory: one API process; shortcut: use a shared store when there are replicas).
const hits = new Map<string, number[]>();
export function assertDomainRate(who: string, now = Date.now()) {
  const recent = (hits.get(who) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 30) throw new AppError(429, "rate_limited", "Too many domain checks. Wait a minute.");
  hits.set(who, [...recent, now]);
}
