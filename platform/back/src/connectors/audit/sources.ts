// AuditSources: public data about the audited business. Pages go through safe-fetch only; the TLS probe
// uses the same public-address rule at connect time. A source that fails becomes a datum with an error,
// so one dead check never sinks the whole audit. Everything returned is untrusted data for the prompt.
import { promises as dnsPromises } from "node:dns";
import { isIP } from "node:net";
import tls from "node:tls";
import type { AuditDatum, AuditSources, AuditTarget } from "../types.js";
import { parseTargetUrl, safeLookup, type FetchedPage, type SafeFetchOptions } from "../safe-fetch.js";
import { crawlSite } from "./crawl.js";
import { dmarcSignals, homepageSignals, mxSignals, pagespeedSignals, robotsSignals, sitemapSignals, spfSignals } from "./signals.js";

/** safe-fetch returning the body as is (HTML not reduced to text): the homepage signals need the tags. */
export type RawFetch = (url: string, opts?: SafeFetchOptions) => Promise<FetchedPage>;

export type DnsResolver = {
  resolveTxt(name: string): Promise<string[][]>;
  resolveMx(name: string): Promise<{ exchange: string; priority: number }[]>;
};

export type TlsInfo = {
  authorized: boolean;
  authorizationError: string | null;
  protocol: string | null;
  issuer: string | null;
  validTo: string | null;
  daysLeft: number | null;
};

export type AuditSourcesOptions = {
  fetchRaw: RawFetch;
  dns?: DnsResolver;
  tlsProbe?: (host: string) => Promise<TlsInfo>;
  pagespeedKey?: string; // PAGESPEED_API_KEY; the API also answers without a key, with a lower quota
  /**
   * Hook for Google Business Profile data (reviews, posts, search keywords). It comes from Metricool,
   * wired by whoever owns that connector; without it the audit simply has no GBP datum.
   */
  businessProfile?: (q: { tenantId: string; target: AuditTarget }) => Promise<AuditDatum[]>;
  now?: () => Date;
};

const PAGESPEED_ENDPOINT = "https://www.googleapis.com/pagespeedonline/v5/runPagespeed";

const errorData = (e: unknown) => ({ error: e instanceof Error ? e.message.slice(0, 300) : String(e).slice(0, 300) });

/** Runs one source; a failure becomes { error } in its datum. */
async function datum(source: string, url: string | undefined, fn: () => Promise<unknown>): Promise<AuditDatum> {
  try {
    return { source, url, data: await fn() };
  } catch (e) {
    return { source, url, data: errorData(e) };
  }
}

const NO_RECORDS = new Set(["ENODATA", "ENOTFOUND", "NXDOMAIN"]);
async function orEmpty<T>(p: Promise<T[]>): Promise<T[]> {
  try {
    return await p;
  } catch (e) {
    if (NO_RECORDS.has((e as { code?: string }).code ?? "")) return [];
    throw e;
  }
}

/** Certificate of host:443. Connects, reads the certificate, closes; nothing is sent. */
export function probeTls(host: string, now: () => Date = () => new Date(), timeoutMs = 10_000): Promise<TlsInfo> {
  parseTargetUrl(`https://${host}/`); // refuses internal names and private IP literals before any socket
  return new Promise((resolve, reject) => {
    const socket = tls.connect({
      host,
      port: 443,
      servername: isIP(host) ? undefined : host,
      lookup: safeLookup,
      rejectUnauthorized: false, // report a bad certificate instead of failing on it
      timeout: timeoutMs,
    });
    socket.once("secureConnect", () => {
      const cert = socket.getPeerCertificate();
      const validTo = cert.valid_to ? new Date(cert.valid_to) : null;
      resolve({
        authorized: socket.authorized,
        authorizationError: socket.authorizationError ? String(socket.authorizationError) : null,
        protocol: socket.getProtocol(),
        issuer: (cert.issuer?.O ?? cert.issuer?.CN ?? null) as string | null,
        validTo: validTo ? validTo.toISOString() : null,
        daysLeft: validTo ? Math.floor((validTo.getTime() - now().getTime()) / 86_400_000) : null,
      });
      socket.end();
    });
    socket.once("timeout", () => socket.destroy(new Error(`timeout after ${timeoutMs} ms`)));
    socket.once("error", reject);
  });
}

export function createAuditSources(opts: AuditSourcesOptions): AuditSources {
  const resolver: DnsResolver = opts.dns ?? dnsPromises;
  const now = opts.now ?? (() => new Date());
  const tlsProbe = opts.tlsProbe ?? ((h: string) => probeTls(h, now));

  return {
    async collect({ tenantId, target, quick, crawl }) {
      const site = parseTargetUrl(target.site);
      const origin = site.origin;
      const host = site.hostname;
      // shortcut: strips a leading www. only, not a full public-suffix lookup; fine for apex or www sites.
      const domain = host.replace(/^www\./, "");

      const pagespeedUrl = new URL(PAGESPEED_ENDPOINT);
      pagespeedUrl.searchParams.set("url", site.toString());
      pagespeedUrl.searchParams.set("strategy", "mobile");
      pagespeedUrl.searchParams.set("locale", "es"); // TODO(verify): Spanish audit titles via locale
      for (const c of ["PERFORMANCE", "SEO", "ACCESSIBILITY", "BEST_PRACTICES"]) pagespeedUrl.searchParams.append("category", c);
      const shownPagespeedUrl = pagespeedUrl.toString(); // without the key
      if (opts.pagespeedKey) pagespeedUrl.searchParams.set("key", opts.pagespeedKey);

      const robots = datum("site.robots", `${origin}/robots.txt`, async () => {
        const r = await opts.fetchRaw(`${origin}/robots.txt`, { maxBytes: 256_000 });
        return r.status === 200 ? { status: r.status, ...robotsSignals(r.text) } : { status: r.status };
      });

      const sitemap = robots.then((rob) => {
        const listed = (rob.data as { sitemaps?: string[] }).sitemaps?.[0];
        const url = listed ?? `${origin}/sitemap.xml`;
        return datum("site.sitemap", url, async () => {
          const r = await opts.fetchRaw(url, { maxBytes: 5_000_000 });
          return { status: r.status, listedInRobots: Boolean(listed), truncated: r.truncated, ...(r.status === 200 ? sitemapSignals(r.text) : { valid: false }) };
        });
      });

      const home = opts.fetchRaw(site.toString());
      home.catch(() => undefined); // awaited below; this only keeps an early failure from being unhandled
      const data = await Promise.all([
        datum("site.homepage", site.toString(), async () => {
          const r = await home;
          if (/html/i.test(r.contentType) && !/<[a-z!]/i.test(r.text)) throw new Error("fetchRaw returned text without tags: it must return the raw HTML");
          return {
            status: r.status,
            finalUrl: r.url,
            contentType: r.contentType.slice(0, 100),
            truncated: r.truncated,
            ...(/html/i.test(r.contentType) ? homepageSignals(r.text, r.url, target.whatsapp) : {}),
          };
        }),
        crawl ? datum("site.pages", site.toString(), async () => crawlSite(opts.fetchRaw, await home)) : null,
        datum("site.https-redirect", `http://${site.host}/`, async () => {
          const r = await opts.fetchRaw(`http://${site.host}/`, { maxBytes: 64_000 });
          return { status: r.status, finalUrl: r.url, redirectsToHttps: r.url.startsWith("https:") };
        }),
        datum("site.tls", `https://${site.host}/`, () => tlsProbe(host)),
        robots,
        sitemap,
        quick ? null : datum("pagespeed.mobile", shownPagespeedUrl, async () => {
          const r = await opts.fetchRaw(pagespeedUrl.toString(), { timeoutMs: 90_000, deadlineMs: 120_000, maxBytes: 20_000_000 });
          if (r.truncated) throw new Error("PageSpeed answer exceeded the size cap");
          return { status: r.status, ...pagespeedSignals(JSON.parse(r.text)) };
        }),
        datum("dns.spf", undefined, async () => ({ domain, ...spfSignals(await orEmpty(resolver.resolveTxt(domain))) })),
        datum("dns.dmarc", undefined, async () => ({ domain, ...dmarcSignals(await orEmpty(resolver.resolveTxt(`_dmarc.${domain}`))) })),
        datum("dns.mx", undefined, async () => ({ domain, ...mxSignals(await orEmpty(resolver.resolveMx(domain))) })),
      ]);

      const gbp = opts.businessProfile && !quick ? await opts.businessProfile({ tenantId, target }).catch((e) => [{ source: "gbp", data: errorData(e) }]) : [];
      return [...data.filter((d): d is AuditDatum => d !== null), ...gbp];
    },
  };
}
