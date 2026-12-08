import { describe, expect, test } from "vitest";
import { makeUrlFetch, MAX_CHARS, MAX_URLS, urlsFrom } from "../src/engine/steps/url-fetch.js";
import type { StepContext } from "../src/engine/types.js";

describe("url-fetch", () => {
  test("takes unique http(s) links from free text, capped", () => {
    const text = "mira https://a.com/x. y https://a.com/x\nhttp://b.org ftp://c.net " + Array.from({ length: 9 }, (_, i) => `https://n${i}.com`).join(" ");
    const urls = urlsFrom(text);
    expect(urls.slice(0, 2)).toEqual(["https://a.com/x", "http://b.org"]);
    expect(urls).toHaveLength(MAX_URLS);
    expect(urlsFrom(undefined)).toEqual([]);
  });

  test("reads each link, clips long pages, and reports failures without failing the step", async () => {
    const handler = makeUrlFetch(async (url) => {
      if (url.includes("bad")) throw new Error("dirección privada");
      if (url.includes("gone")) return { url, status: 404, contentType: "text/html", text: "", truncated: false };
      return { url, status: 200, contentType: "text/html", text: "x".repeat(MAX_CHARS + 10), truncated: false };
    });
    const ctx = { job: { input: { fuentes: "https://ok.com https://bad.local https://gone.com" } } } as unknown as StepContext;
    const res = await handler(ctx);
    expect(res).toMatchObject({
      status: "succeeded",
      output: {
        pages: [
          { url: "https://ok.com", truncated: true },
          { url: "https://bad.local", error: "dirección privada" },
          { url: "https://gone.com", error: "HTTP 404" },
        ],
      },
    });
    expect((res as { output: { pages: { text?: string }[] } }).output.pages[0]!.text).toHaveLength(MAX_CHARS);
  });
});
