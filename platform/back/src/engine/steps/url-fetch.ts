import { safeFetchText } from "../../connectors/safe-fetch.js";
import type { StepHandler } from "../types.js";

// Reads the reference links the user pasted in the job's `fuentes` field, so the model sees the pages,
// not just their URLs. Every fetch goes through safe-fetch (no private addresses). A link that fails is
// reported in the output and never fails the step: the article can be written without it.
export const MAX_URLS = 5;
export const MAX_CHARS = 8000;
const URL_RE = /\bhttps?:\/\/[^\s<>"')\]]+/gi;

export function urlsFrom(value: unknown): string[] {
  if (typeof value !== "string") return [];
  return [...new Set([...value.matchAll(URL_RE)].map((m) => m[0].replace(/[.,;:!?]+$/, "")))].slice(0, MAX_URLS);
}

export const makeUrlFetch =
  (fetchText: typeof safeFetchText = safeFetchText): StepHandler =>
  async (ctx) => {
    const pages = await Promise.all(
      urlsFrom((ctx.job.input as { fuentes?: unknown }).fuentes).map(async (url) => {
        try {
          const page = await fetchText(url, { deadlineMs: 20_000 });
          if (page.status >= 400) return { url, error: `HTTP ${page.status}` };
          return { url, text: page.text.slice(0, MAX_CHARS), truncated: page.truncated || page.text.length > MAX_CHARS };
        } catch (e) {
          return { url, error: e instanceof Error ? e.message : String(e) };
        }
      }),
    );
    return { status: "succeeded", output: { pages } };
  };

export const urlFetch = makeUrlFetch();
