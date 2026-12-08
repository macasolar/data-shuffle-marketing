import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createMetricoolClient, offsetOf } from "../../src/connectors/metricool/client.js";
import { createTokenCipher } from "../../src/connectors/metricool/crypto.js";
import type { MetricoolPostInput } from "../../src/connectors/types.js";
import { fakeMcp } from "./metricool-mcp-fake.js";

const KEY = randomBytes(32).toString("base64");

describe("token cipher", () => {
  const c = createTokenCipher(KEY);
  it("round trips with a fresh IV each time", () => {
    const a = c.encrypt("secret-token");
    expect(c.decrypt(a)).toBe("secret-token");
    expect(c.encrypt("secret-token")).not.toBe(a);
    expect(a).not.toContain("secret");
  });
  it("rejects a tampered value, a truncated tag and another key", () => {
    const [v, iv, tag, ct] = c.encrypt("secret-token").split(".") as [string, string, string, string];
    const flipped = Buffer.from(ct, "base64url");
    flipped[0]! ^= 1;
    expect(() => c.decrypt([v, iv, tag, flipped.toString("base64url")].join("."))).toThrow();
    expect(() => c.decrypt([v, iv, Buffer.from(tag, "base64url").subarray(0, 4).toString("base64url"), ct].join("."))).toThrow();
    expect(() => createTokenCipher(randomBytes(32).toString("base64")).decrypt([v, iv, tag, ct].join("."))).toThrow();
    expect(() => createTokenCipher(randomBytes(16).toString("base64"))).toThrow(/32 bytes/);
  });
});

const post = (over: Partial<MetricoolPostInput> = {}): MetricoolPostInput => ({
  brandId: "7655806",
  network: "linkedin",
  text: "Hola",
  publishAt: "2026-12-10T09:00:00-05:00",
  timezone: "America/Panama",
  mediaUrls: ["https://media.example/a.png"],
  mode: "draft",
  ...over,
});

function setup(scope: "read" | "write", replies: Record<string, unknown> = {}, reviewers?: string) {
  const mcp = fakeMcp({
    createScheduledPost: { data: { id: 42, plannerUrl: "https://app.metricool.com/x" } },
    createScheduledPostForReview: { id: "r1" },
    getScheduledPosts: { data: [{ id: 7, text: "Hola", providers: [{ network: "gmb" }, { network: "linkedin" }], publicationDate: { dateTime: "2026-12-10T09:00:00", timezone: "America/Panama" } }, { nope: true }] },
    getBrandSettings: [{ id: 7655806, label: "Data-Shuffle", facebook: "page", instagram: "data.shuffle", twitter: "" }],
    getBestTimeToPostByNetwork: [{ dateTime: "2026-12-10T08:00:00", value: 3 }, { dateTime: "2026-12-11T14:00:00", value: 9 }],
    getAnalyticsDataByMetrics: { data: { IGPO01: 5 } },
    ...replies,
  });
  const client = createMetricoolClient({ scope, token: async (s) => `${s}-token`, connect: mcp.connect, reviewers, log: () => {} });
  return { client, calls: mcp.calls };
}

describe("MetricoolClient", () => {
  it("schedules a draft with the write token, never live", async () => {
    const { client, calls } = setup("write");
    expect(await client.schedulePost(post({ firstComment: "Primer comentario" }))).toEqual({ id: "42" });
    const [call] = calls;
    expect(call).toMatchObject({ tool: "createScheduledPost", bearer: "write-token", args: { blogId: "7655806", date: "2026-12-10T09:00:00-05:00" } });
    const info = JSON.parse(call!.args.info as string);
    expect(info).toMatchObject({
      draft: true,
      autoPublish: false,
      text: "Hola",
      firstCommentText: "Primer comentario",
      media: ["https://media.example/a.png"],
      providers: [{ network: "linkedin" }],
      publicationDate: { dateTime: "2026-12-10T09:00:00", timezone: "America/Panama" },
      linkedinData: { type: "post" },
    });
  });

  it("maps gbp to gmb and review mode to createScheduledPostForReview, still not auto-published", async () => {
    const { client, calls } = setup("write", {}, "jose@example.com");
    await client.schedulePost(post({ network: "gbp", mode: "review" }));
    expect(calls[0]).toMatchObject({ tool: "createScheduledPostForReview", args: { reviewers: "jose@example.com", approvalSystem: "any" } });
    const info = JSON.parse(calls[0]!.args.info as string);
    expect(info).toMatchObject({ autoPublish: false, providers: [{ network: "gmb" }], gmbData: { type: "publication" } });
  });

  it("refuses to schedule from a read client, without reviewers, or with bad input", async () => {
    await expect(setup("read").client.schedulePost(post())).rejects.toThrow(/write scope/);
    await expect(setup("write").client.schedulePost(post({ mode: "review" }))).rejects.toThrow(/reviewer/);
    await expect(setup("write").client.schedulePost(post({ publishAt: "2026-12-10 09:00" }))).rejects.toThrow(/offset/);
    await expect(setup("write").client.schedulePost(post({ mediaUrls: ["file:///x.png"] }))).rejects.toThrow(/https/);
  });

  it("fails when the response has no post id, and relays tool errors", async () => {
    await expect(setup("write", { createScheduledPost: { ok: true } }).client.schedulePost(post())).rejects.toThrow(/no post id/);
    await expect(setup("write", { createScheduledPost: new Error("date in the past") }).client.schedulePost(post())).rejects.toThrow(/date in the past/);
  });

  it("reads with the read token even from a write client, and validates rows", async () => {
    const { client, calls } = setup("write");
    const posts = await client.getScheduledPosts({ brandId: "7655806", from: "2026-12-10", to: "2026-12-10" });
    expect(posts).toEqual([
      { id: "7", network: "gbp", text: "Hola", publishAt: "2026-12-10T09:00:00-05:00" },
      { id: "7", network: "linkedin", text: "Hola", publishAt: "2026-12-10T09:00:00-05:00" },
    ]);
    expect(calls[0]).toMatchObject({
      tool: "getScheduledPosts",
      bearer: "read-token",
      args: { brandId: "7655806", fromDate: "2026-12-10T00:00:00-05:00", toDate: "2026-12-10T23:59:59-05:00", timezone: "America/Panama" },
    });
  });

  it("lists brands, best time, analytics", async () => {
    const { client, calls } = setup("read");
    expect(await client.listBrands()).toEqual([{ id: "7655806", name: "Data-Shuffle", networks: ["facebook", "instagram"] }]);
    expect(await client.bestTime({ brandId: "1", network: "linkedin", from: "2026-12-10", to: "2026-12-16", timezone: "America/Panama" })).toBe("2026-12-11T14:00:00-05:00");
    expect(await client.bestTime({ brandId: "1", network: "gbp", from: "2026-12-10", to: "2026-12-16", timezone: "America/Panama" })).toBeNull();
    expect(await client.getAnalytics({ brandId: "1", network: "instagram", metrics: ["IGPO01"], from: "2026-11-01", to: "2026-11-30" })).toEqual({ IGPO01: 5 });
    expect(calls.map((c) => c.tool)).toEqual(["getBrandSettings", "getBestTimeToPostByNetwork", "getAnalyticsDataByMetrics"]);
    expect(calls.every((c) => c.bearer === "read-token")).toBe(true);
  });

  it("returns no post metrics or keywords until their metric ids are verified", async () => {
    const { client, calls } = setup("read");
    expect(await client.getPostMetrics({ brandId: "1", from: "2026-11-01", to: "2026-11-30" })).toEqual([]);
    expect(await client.getGbpSearchKeywords({ brandId: "1", from: "2026-11-01", to: "2026-11-30" })).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("computes zone offsets", () => {
    expect(offsetOf("America/Panama", new Date("2026-07-01T12:00:00Z"))).toBe("-05:00");
    expect(offsetOf("UTC", new Date())).toBe("+00:00");
  });
});
