// The tenant-1 settings come from the repo's facts/company.md; nothing here touches a database or the KB.
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { GitHubSiteSettings } from "../src/connectors/site/github.js";
import { dataShuffleSettings } from "../src/seed/data-shuffle.js";

describe("seed:tenant", () => {
  test("Data-Shuffle's settings read facts/company.md and pass the site connector's own validation", () => {
    const s = dataShuffleSettings(readFileSync(new URL("../../../marketing/facts/company.md", import.meta.url), "utf8"));
    expect(s.whatsapp).toMatch(/^\+507 [\d-]+$/);
    expect(s.siteUrl).toMatch(/^https:\/\//);
    expect(s.metricool).toEqual({ brandId: "7655806", mode: "draft" });
    expect(GitHubSiteSettings.safeParse(s.site).success).toBe(true);
    expect(() => dataShuffleSettings("sin datos")).toThrow();
  });
});
