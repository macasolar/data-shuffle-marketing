// Model aliases a workflow step may name, resolved to provider model ids.
// Ids checked against @ai-sdk/google 4.0.133's own catalog (src/google-model-catalog.ts) on 2026-12-05,
// and priced on Google's official pricing page (see llm/prices.ts).
export const MODEL_ALIASES = {
  "default-writer": { provider: "google", model: "gemini-3.8-flash" },
  // Cheaper model for the second-pass review (guardrail 5).
  "default-reviewer": { provider: "google", model: "gemini-3.5-flash-lite" },
  "default-image": { provider: "google", model: "gemini-nano-banana-2.1" },
} as const;

export type ModelAlias = keyof typeof MODEL_ALIASES;
export const isModelAlias = (s: string): s is ModelAlias => s in MODEL_ALIASES;
export const resolveModel = (alias: ModelAlias) => MODEL_ALIASES[alias];
