import { z } from "zod";
import { ScheduledWithoutIdError, type MetricoolBrand, type MetricoolClient, type MetricoolNetwork, type MetricoolScheduledPost } from "../types.js";
import { callTool, httpTransport, unwrap, warn, type Connect, type Log } from "./mcp.js";
import { METRICOOL_MCP_URL } from "./oauth.js";
import type { Scope } from "./store.js";

// Metricool over its MCP server. Tool names and argument names come from the tool schemas Metricool publishes
// (read 2026-12-06). The shapes of the tool RESULTS are not documented there: every parser below is lenient,
// validated with zod, and marked TODO(verify) until checked against a real response on the VM (milestone M1).

export type MetricoolClientOptions = {
  /** Access token for a scope (MetricoolAuth.accessToken bound to the tenant). */
  token: (scope: Scope) => Promise<string>;
  /** The scope this client was created for; only a "write" client may schedule. */
  scope: Scope;
  connect?: Connect;
  timezone?: string;
  /** Comma-separated reviewer emails, required by createScheduledPostForReview (mode "review"). Read when a post is sent. */
  reviewers?: string | (() => Promise<string | undefined>);
  log?: Log;
};

// Interface network -> Metricool provider name ("gmb" is Google Business Profile in createScheduledPost).
const PROVIDER: Record<MetricoolNetwork, string> = { linkedin: "linkedin", instagram: "instagram", facebook: "facebook", gbp: "gmb" };
const FROM_PROVIDER: Record<string, string> = { gmb: "gbp" };
// "Always you need to add the networkData for the posts": the default type of each network, as the schema lists them.
const NETWORK_DATA: Record<MetricoolNetwork, Record<string, unknown>> = {
  linkedin: { linkedinData: { type: "post" } },
  instagram: { instagramData: { type: "POST" } },
  facebook: { facebookData: { type: "POST" } },
  gbp: { gmbData: { type: "publication" } },
};
// getBestTimeToPostByNetwork accepts only these.
const BEST_TIME_NETWORKS = new Set(["twitter", "facebook", "instagram", "linkedin", "youtube", "tiktok"]);

const ISO_WITH_OFFSET = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;
const Id = z.union([z.string().min(1), z.number()]).transform(String);

/** "+HH:MM" offset of an IANA zone at a given instant, e.g. "-05:00" for America/Panama. */
export function offsetOf(timezone: string, at: Date): string {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: timezone, timeZoneName: "longOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  return name === "GMT" ? "+00:00" : name.slice(3);
}
// A bare YYYY-MM-DD becomes the start or end of that day in the zone; a full date-time passes through.
const dayStart = (day: string, tz: string) => (day.length > 10 ? day : `${day}T00:00:00${offsetOf(tz, new Date(`${day}T12:00:00Z`))}`);
const dayEnd = (day: string, tz: string) => (day.length > 10 ? day : `${day}T23:59:59${offsetOf(tz, new Date(`${day}T12:00:00Z`))}`);
/** A local "YYYY-MM-DDTHH:mm:ss" in a zone, as ISO with its offset. */
const withOffset = (local: string, tz: string) => (ISO_WITH_OFFSET.test(local) ? local : `${local.slice(0, 19)}${offsetOf(tz, new Date(`${local.slice(0, 10)}T12:00:00Z`))}`);

// TODO(verify): result shapes. createScheduledPost "includes a plannerUrl"; the id field name is assumed.
const ScheduleResult = z.union([z.looseObject({ id: Id }), z.array(z.looseObject({ id: Id })).min(1).transform((a) => a[0]!)]);
const BrandRow = z.looseObject({ id: Id.optional(), blogId: Id.optional(), label: z.string().optional(), name: z.string().optional(), networks: z.array(z.string()).optional() });
const ScheduledRow = z.looseObject({
  id: Id,
  text: z.string().default(""),
  providers: z.array(z.looseObject({ network: z.string() })).default([]),
  publicationDate: z.looseObject({ dateTime: z.string(), timezone: z.string().optional() }).optional(),
});
const BestTimeRow = z.looseObject({ value: z.number(), dateTime: z.string().optional(), date: z.string().optional() });
// Keys whose presence on a brand means that network is connected. TODO(verify) against getBrandSettings.
const BRAND_NETWORK_KEYS = ["facebook", "instagram", "linkedin", "linkedinCompany", "gmb", "twitter", "tiktok", "youtube", "pinterest", "threads", "bluesky"];

function rows<T extends z.ZodType>(schema: T, payload: unknown, what: string, log: Log): z.infer<T>[] {
  const list = unwrap(payload);
  if (!Array.isArray(list)) {
    log(`metricool ${what}: expected a list, got ${typeof list}`);
    return [];
  }
  const out: z.infer<T>[] = [];
  for (const item of list) {
    const r = schema.safeParse(item);
    if (r.success) out.push(r.data);
    else log(`metricool ${what}: dropped an item that does not match the expected shape`, r.error.issues.slice(0, 3));
  }
  return out;
}

export function createMetricoolClient(opts: MetricoolClientOptions): MetricoolClient {
  const connect = opts.connect ?? httpTransport(METRICOOL_MCP_URL);
  const tz = opts.timezone ?? "America/Panama";
  const log = opts.log ?? warn;
  // Reads always go with the read token, whatever scope the client was made for.
  const read = async (name: string, args: Record<string, unknown>) => callTool(connect, await opts.token("read"), name, args);

  return {
    async listBrands(): Promise<MetricoolBrand[]> {
      return rows(BrandRow, await read("getBrandSettings", {}), "getBrandSettings", log).flatMap((b) => {
        const id = b.id ?? b.blogId;
        if (!id) return [];
        const networks = b.networks ?? BRAND_NETWORK_KEYS.filter((k) => Boolean((b as Record<string, unknown>)[k]));
        return [{ id, name: b.label ?? b.name ?? id, networks }];
      });
    },

    async schedulePost(post) {
      if (opts.scope !== "write") throw new Error("schedulePost needs a client created with the write scope");
      if (!ISO_WITH_OFFSET.test(post.publishAt)) throw new Error("publishAt must be ISO 8601 with an offset");
      if (post.mediaUrls.some((u) => !/^https:\/\//.test(u))) throw new Error("Metricool needs public https media URLs");
      const provider = PROVIDER[post.network];
      // Never live: autoPublish false always (Metricool then only notifies the phone app), and draft in draft mode.
      const info = {
        autoPublish: false,
        draft: post.mode === "draft",
        descendants: [],
        firstCommentText: post.firstComment ?? "",
        hasNotReadNotes: false,
        media: post.mediaUrls,
        mediaAltText: [],
        providers: [{ network: provider }],
        publicationDate: { dateTime: post.publishAt.slice(0, 19), timezone: post.timezone },
        shortener: false,
        smartLinkData: { ids: [] },
        text: post.text,
        ...NETWORK_DATA[post.network],
      };
      const base = { blogId: post.brandId, date: post.publishAt, info: JSON.stringify(info) };
      let tool = "createScheduledPost";
      let args: Record<string, unknown> = base;
      if (post.mode === "review") {
        // TODO(verify): needs a Metricool plan with team management; the tool errors otherwise.
        const reviewers = typeof opts.reviewers === "function" ? await opts.reviewers() : opts.reviewers;
        if (!reviewers) throw new Error("mode review needs reviewer emails (tenant settings.metricool.reviewers)");
        tool = "createScheduledPostForReview";
        args = { ...base, reviewers, approvalSystem: "any", notify: true };
      }
      const payload = await callTool(connect, await opts.token("write"), tool, args);
      const r = ScheduleResult.safeParse(unwrap(payload));
      if (!r.success) throw new ScheduledWithoutIdError(`${tool}: no post id in the response`); // TODO(verify) the id field
      return { id: r.data.id };
    },

    async getScheduledPosts(q): Promise<MetricoolScheduledPost[]> {
      const payload = await read("getScheduledPosts", { brandId: q.brandId, fromDate: dayStart(q.from, tz), toDate: dayEnd(q.to, tz), timezone: tz, extendedRange: false });
      return rows(ScheduledRow, payload, "getScheduledPosts", log).flatMap((p) =>
        p.providers.map((pr) => ({
          id: p.id,
          network: FROM_PROVIDER[pr.network] ?? pr.network,
          text: p.text,
          publishAt: p.publicationDate ? withOffset(p.publicationDate.dateTime, p.publicationDate.timezone ?? tz) : "",
        })),
      );
    },

    async getPostMetrics() {
      // TODO(verify): per-post clicks, impressions and interactions are Data Studio field ids (e.g. "IGPO01") that
      // getAnalyticsAvailableMetrics lists per network and connector "posts"; their ids and the result shape are not
      // confirmed offline, so nothing is guessed.
      log("metricool getPostMetrics: post metric ids not verified yet, returning no metrics");
      return [];
    },

    async getGbpSearchKeywords() {
      // TODO(verify): network googleBusinessProfile, connector "keyworks" (sic, as Metricool spells it); ids unconfirmed.
      log("metricool getGbpSearchKeywords: keyword metric ids not verified yet, returning none");
      return [];
    },

    async bestTime(q) {
      if (!BEST_TIME_NETWORKS.has(q.network)) return null; // gbp is not accepted by the tool
      const payload = await read("getBestTimeToPostByNetwork", {
        brandId: q.brandId,
        fromDate: dayStart(q.from, q.timezone),
        toDate: dayEnd(q.to, q.timezone),
        timezone: q.timezone,
        socialNetwork: q.network,
      });
      // TODO(verify): "a list of hours and days with a value"; the field holding the time is assumed.
      const best = rows(BestTimeRow, payload, "getBestTimeToPostByNetwork", log)
        .filter((r) => (r.dateTime ?? r.date ?? "").length >= 16)
        .sort((a, b) => b.value - a.value)[0];
      if (!best) return null;
      const at = withOffset(`${(best.dateTime ?? best.date)!.slice(0, 16)}:00`, q.timezone);
      return ISO_WITH_OFFSET.test(at) ? at : null;
    },

    async getAnalytics(q) {
      // `network` is encoded in each metric id (network + connector + index), so the tool does not take it.
      const payload = await read("getAnalyticsDataByMetrics", { brandId: q.brandId, from: dayStart(q.from, tz), to: dayEnd(q.to, tz), metrics: q.metrics });
      const data = unwrap(payload);
      return data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : { data };
    },
  };
}
